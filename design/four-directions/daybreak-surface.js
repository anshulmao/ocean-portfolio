// Only the Daybreak backdrop loops. The scroll reveals are still one-shot.
const shore = document.querySelector('.shore');
const skySwitch = document.querySelector('[data-daybreak-switch]');
const motionSwitch = document.querySelector('[data-daybreak-motion]');
const waterline = document.querySelector('[data-daybreak-waterline]');
const air = waterline?.querySelector('[data-daybreak-air]');
const ambient = air?.querySelector('[data-daybreak-ambient]');
if (shore && skySwitch && motionSwitch && air && ambient) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const connection = navigator.connection;
  const night = document.querySelector('[data-daybreak-night]');
  const scenes = new Map();
  let active = 'dawn', desired = 'dawn', visible = false, userPaused = false, submergedCamera = false, action = 0, request = 0;

  const systemAllowsMotion = () =>
    !reduced.matches && !connection?.saveData && 'IntersectionObserver' in window;
  const mayAnimate = () => systemAllowsMotion() && !userPaused && !submergedCamera && !document.hidden && visible;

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

  register(air.querySelector('[data-scene="dawn"]'), 'dawn');
  async function playback() {
    const allow = mayAnimate(), currentRequest = ++request;
    syncAmbient();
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

  // The rare sighting has its own clock, independent of the looping surface file.
  // Keep only visible daytime time on the clock; the review flag never affects normal visits.
  const randomBetween = (min, max) => min + (max - min) * Math.random();
  const reviewSighting = new URLSearchParams(location.search).get('sighting') === 'preview';
  const fish = [...ambient.querySelectorAll('[data-daybreak-fish]')];
  let sightingTimer = 0, sightingDeadline = 0, swimmers = [];
  let sightingWait = reviewSighting ? 850 : randomBetween(32000, 74000);
  const daytimeMoving = () => active === 'dawn' && mayAnimate();

  function launchSighting() {
    sightingTimer = 0;
    if (!daytimeMoving() || swimmers.length || !fish[0]?.animate) return;
    const flip = Math.random() < .5;
    const group = Math.round(randomBetween(2, 4));
    const lane = randomBetween(332, 349);
    ambient.dataset.sighting = 'passing';
    swimmers = fish.slice(0, group).map((mark, i) => {
      const near = randomBetween(.36, .62);
      const rise = randomBetween(14, 31) * (1 + near * .3);
      const start = randomBetween(270, 345) + i * randomBetween(8, 21);
      const spread = randomBetween(245, 365);
      const water = lane + randomBetween(-8, 13) + i * 3;
      const pose = (x, y, angle) =>
        `translate(${flip ? 1000 - x : x}px,${y}px) rotate(${flip ? -angle : angle}deg) scale(${flip ? -near : near},${near})`;
      return mark.animate([
        { transform: pose(start, water + 6, -12), opacity: 0, offset: 0 },
        { transform: pose(start + spread * .09, water - rise * .55, -12), opacity: .62, offset: .10 },
        { transform: pose(start + spread * .29, water - rise, 2), opacity: .82, offset: .30 },
        { transform: pose(start + spread * .53, water - 1, 13), opacity: .66, offset: .55 },
        { transform: pose(start + spread * .68, water - rise * .49, -3), opacity: .60, offset: .70 },
        { transform: pose(start + spread * .92, water - 1, 11), opacity: .37, offset: .91 },
        { transform: pose(start + spread, water + 7, 19), opacity: 0, offset: 1 },
      ], { duration: randomBetween(2480, 3620), delay: i * randomBetween(85, 200), easing: 'linear' });
    });
    void Promise.allSettled(swimmers.map((animation) => animation.finished)).then(() => {
      swimmers = [];
      delete ambient.dataset.sighting;
      sightingWait = randomBetween(63000, 123000);
      syncAmbient();
    });
  }

  function syncAmbient() {
    const running = daytimeMoving();
    const held = active === 'dawn' && userPaused && !submergedCamera && systemAllowsMotion() && !document.hidden && visible;
    document.body.toggleAttribute('data-daybreak-ambient-on', running);
    document.body.toggleAttribute('data-daybreak-ambient-held', held);
    if (running) {
      for (const animation of swimmers) if (animation.playState === 'paused') animation.play();
      if (!sightingTimer && !swimmers.length && fish[0]?.animate) {
        sightingDeadline = performance.now() + sightingWait;
        sightingTimer = setTimeout(launchSighting, sightingWait);
      }
    } else {
      for (const animation of swimmers) if (animation.playState === 'running') animation.pause();
      if (sightingTimer) {
        clearTimeout(sightingTimer);
        sightingTimer = 0;
        sightingWait = Math.max(0, sightingDeadline - performance.now());
      }
    }
  }

  // Reversible scroll progress drives a virtual camera, not a timed transition.
  // The waterline mask and its highlight use the same wave points.
  const stage = waterline.querySelector('.daybreak-camera');
  const edge = stage.querySelector('[data-daybreak-edge]');
  const band = stage.querySelector('[data-daybreak-band]');
  const clamp = (value) => Math.max(0, Math.min(1, value));
  const ease = (value) => { const t = clamp(value); return t * t * (3 - 2 * t); };
  const ramp = (value, start, end) => ease((value - start) / (end - start));
  let paintQueued = 0, lastProgress = -1, lastStageHeight = 0;
  function paintCamera() {
    paintQueued = 0;
    if (!waterline.hasAttribute('data-camera-motion')) return;
    const bounds = waterline.getBoundingClientRect();
    const height = stage.offsetHeight;
    const progress = clamp(-bounds.top / Math.max(1, bounds.height - height));
    if (Math.abs(progress - lastProgress) < .0005 && height === lastStageHeight) return;
    lastProgress = progress;
    lastStageHeight = height;
    const p = ease(progress);
    const y = 110 - 128 * p;
    const swell = 1.4 + 1.8 * Math.sin(Math.PI * p);
    const points = Array.from({ length: 43 }, (_, i) => {
      const x = i * 100 / 42;
      const wave = Math.sin(x * .073 + p * 3.2) + .40 * Math.sin(x * .173 + .6 - p * 3) + .11 * Math.sin(x * .37 + p * 4.3);
      return [x, y + wave * swell + (x - 50) * .048];
    });
    const mask = points.map(([x, depth]) => `${x.toFixed(2)}% ${depth.toFixed(2)}%`).join(', ');
    const path = (curve, shift = 0) =>
      curve.map(([x, depth]) => `${x.toFixed(2)} ${(depth + shift).toFixed(2)}`).join(' L ');
    const change = {
      '--camera-lift': `${(-height * (.69 * p)).toFixed(2)}px`,
      '--camera-pitch': `${(8.5 * p).toFixed(2)}deg`,
      '--camera-near': (1 + p * .19).toFixed(4),
      '--camera-mask': `polygon(${mask},100% 100%,0 100%)`,
      '--camera-shallows': (.98 - .34 * ramp(progress, .48, 1)).toFixed(4),
      '--camera-shallow-lift': `${(-height * .31 * p).toFixed(2)}px`,
      '--camera-shallow-scale': (1.07 + p * .27).toFixed(4),
      '--camera-depth': ramp(progress, .46, .91).toFixed(4),
      '--camera-deep-lift': `${(-height * .092 * p).toFixed(2)}px`,
      '--camera-deep-scale': (1.08 + p * .13).toFixed(4),
      '--camera-light-lift': `${(-height * .43 * p).toFixed(2)}px`,
      '--camera-light-shear': `${(54 * p).toFixed(2)}px`,
      '--camera-roll': `${(9 * p).toFixed(2)}deg`,
      '--camera-rays': (.63 * ramp(progress, .12, .54) * (1 - .34 * ramp(progress, .67, 1))).toFixed(4),
      '--camera-seam': (.67 * ramp(progress, .08, .25) * (1 - ramp(progress, .76, .98))).toFixed(4),
      '--camera-paper': ramp(progress, .65, 1).toFixed(4),
    };
    for (const [property, value] of Object.entries(change)) stage.style.setProperty(property, value);
    edge.setAttribute('d', `M ${path(points)}`);
    band.setAttribute('d', `M ${path(points, -1.2)} L ${path([...points].reverse(), 2.4)} Z`);
    stage.dataset.cameraProgress = progress.toFixed(3);
    waterline.style.setProperty('--camera-copy-lift', `${(-height * .146 * ramp(progress, .27, .87)).toFixed(2)}px`);
    const below = progress > .78;
    if (below !== submergedCamera) {
      submergedCamera = below;
      waterline.toggleAttribute('data-camera-underwater', below);
      void playback();
    }
  }
  function queueCameraPaint() {
    if (!paintQueued && waterline.hasAttribute('data-camera-motion')) {
      paintQueued = requestAnimationFrame(paintCamera);
    }
  }
  function syncCameraMode() {
    const enabled = systemAllowsMotion();
    waterline.toggleAttribute('data-camera-motion', enabled);
    if (enabled) {
      lastProgress = -1;
      queueCameraPaint();
    } else {
      if (paintQueued) cancelAnimationFrame(paintQueued);
      paintQueued = 0;
      stage.removeAttribute('style');
      waterline.style.removeProperty('--camera-copy-lift');
      waterline.removeAttribute('data-camera-underwater');
      submergedCamera = false;
      delete stage.dataset.cameraProgress;
    }
  }
  window.addEventListener('scroll', queueCameraPaint, { passive: true });
  window.addEventListener('resize', queueCameraPaint, { passive: true });
  skySwitch.hidden = false;
  syncCameraMode();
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
      air.insertBefore(node, night);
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
    syncCameraMode();
    renderMotionControl();
    void playback();
  }
  reduced.addEventListener('change', updateSystemMotion);
  connection?.addEventListener('change', updateSystemMotion);
  document.addEventListener('visibilitychange', playback);
}
