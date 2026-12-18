// The original scene supplies both the still and the animated water. Repaint only
// the visible water bands in a small 2D canvas; the horizon, sky, and text never bob.
const surface = document.querySelector('[data-water]');
const control = document.querySelector('[data-water-control]');
const observerSupport = 'IntersectionObserver' in window && 'ResizeObserver' in window;

if (surface && control && observerSupport) {
  const canvas = surface.querySelector('canvas');
  const photo = surface.querySelector('[data-water-image]');
  const label = control.querySelector('span');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const painter = canvas.getContext('2d', { alpha: true });
  // Each first-party day/night photo has the same waterline near 47.5% down.
  const horizon = 0.475;
  const key = 'daybreak-study-water-paused';
  let paused = false, visible = false, frameTimer = null, box = null;
  try { paused = sessionStorage.getItem(key) === 'yes'; } catch { /* Optional preference. */ }

  const active = () => !paused && !reduce.matches && visible && !document.hidden
    && photo.naturalWidth && box && box.bottom - box.top >= 8 && painter;

  function fit() {
    if (!surface.clientWidth || !surface.clientHeight || !photo.naturalWidth) return;
    if (reduce.matches) return;
    const cssWidth = surface.clientWidth;
    const cssHeight = surface.clientHeight;
    const ratio = Math.min(1, 720 / cssWidth, 480 / cssHeight);
    const width = Math.round(cssWidth * ratio);
    const height = Math.round(cssHeight * ratio);
    const naturalW = photo.naturalWidth, naturalH = photo.naturalHeight;
    const scale = Math.max(width / naturalW, height / naturalH);
    const [xPercent, yPercent] = getComputedStyle(photo).objectPosition.split(' ').map(parseFloat);
    const x = (width - naturalW * scale) * xPercent / 100;
    const y = (height - naturalH * scale) * yPercent / 100;
    const top = Math.max(0, Math.ceil(y + naturalH * scale * horizon));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    box = { width, bottom: height, top, scale, x, y, naturalW, naturalH };
  }

  function frame() {
    frameTimer = null;
    if (!active()) return;
    const { width, bottom, top, scale, x, y, naturalW, naturalH } = box;
    const time = performance.now() / 1000;
    const step = Math.max(2, Math.floor((bottom - top) / 62));
    painter.clearRect(0, top, width, bottom - top);
    // Subpixel displacements advance gently instead of zooming the entire photo.
    for (let dy = top; dy < bottom; dy += step) {
      const h = Math.min(step, bottom - dy);
      const depth = (dy - top) / (bottom - top);
      const weight = Math.min(1, depth * 5);
      const driftX = weight * (Math.sin(depth * 18 - time * 0.72) * 3.6
        + Math.sin(depth * 30 + time * 0.41) * 1.2);
      const driftY = weight * Math.sin(depth * 14 - time * 0.61) * 1.45;
      const inset = weight * 5.1;
      const sx = Math.max(0, (-x + inset + driftX) / scale);
      const sw = Math.max(1, Math.min(naturalW - sx, (width - inset * 2) / scale));
      const sh = h / scale;
      const sy = Math.min(naturalH - sh, Math.max(0, (dy - y + driftY) / scale));
      painter.globalAlpha = weight;
      painter.drawImage(photo, sx, sy, sw, sh, 0, dy, width, h);
    }
    painter.globalAlpha = 1;
    canvas.hidden = false;
    frameTimer = window.setTimeout(frame, 74);
  }

  function refresh() {
    control.hidden = !painter || !photo.naturalWidth || reduce.matches;
    control.setAttribute('aria-pressed', String(paused));
    label.textContent = paused ? 'Resume water' : 'Pause water';
    if (active()) {
      if (frameTimer === null) frame();
    } else {
      if (frameTimer !== null) window.clearTimeout(frameTimer);
      frameTimer = null;
      if (reduce.matches) canvas.hidden = true;
    }
  }

  if (painter) {
    control.addEventListener('click', () => {
      paused = !paused;
      try { sessionStorage.setItem(key, paused ? 'yes' : 'no'); } catch { /* Optional preference. */ }
      refresh();
    });
    photo.addEventListener('load', () => { fit(); refresh(); });
    reduce.addEventListener('change', () => { fit(); refresh(); });
    document.addEventListener('visibilitychange', refresh);
    new ResizeObserver(() => { fit(); refresh(); }).observe(surface);
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      refresh();
    }).observe(surface);
    fit();
    refresh();
  }
}

