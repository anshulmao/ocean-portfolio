// Only the Daybreak backdrop loops. The scroll reveals are still one-shot.
const shore = document.querySelector('.shore');
const skySwitch = document.querySelector('[data-daybreak-switch]');
const waterline = document.querySelector('[data-daybreak-waterline]');
const air = waterline?.querySelector('[data-daybreak-air]');
const ambient = air?.querySelector('[data-daybreak-ambient]');
const themeKey = 'daybreak:sky';
function savedSky() {
  try { return sessionStorage.getItem(themeKey) === 'night' ? 'night' : 'dawn'; }
  catch { return 'dawn'; }
}
function paintSky(name, remember = false) {
  document.body.dataset.daybreakSky = name === 'night' ? 'night' : 'day';
  skySwitch?.setAttribute('aria-checked', String(name === 'night'));
  if (remember) {
    try { sessionStorage.setItem(themeKey, name); } catch { /* Private browsing may block storage. */ }
  }
}
if (shore && skySwitch && air && ambient) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const connection = navigator.connection;
  const preferCanvas2D = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  const watchQuery = (query, listener) => {
    if (query.addEventListener) query.addEventListener('change', listener);
    else query.addListener?.(listener);
  };
  const marker = document.querySelector('.dv-track-dot');
  if (marker && !CSS.supports('animation-timeline: view()')) {
    const followScroll = () => {
      const {top, height} = marker.parentElement.getBoundingClientRect();
      const fraction = reduced.matches ? 0 : Math.max(0, Math.min(1, (innerHeight - top) / (innerHeight + height)));
      marker.style.top = (5 + fraction * 90) + '%';
      marker.style.left = (50 + 16 * Math.sin(fraction * Math.PI * 4)) + '%';
    };
    window.addEventListener('scroll', followScroll, {passive:true});
    window.addEventListener('resize', followScroll);
    watchQuery(reduced, followScroll);
    followScroll();
  }
  const night = document.querySelector('[data-daybreak-night]');
  const scenes = new Map();
  const surfaceInViewport = () => {
    const {top, bottom, width} = shore.getBoundingClientRect();
    return width > 0 && bottom > 0 && top < innerHeight;
  };
  let active = 'dawn', desired = 'dawn', visible = surfaceInViewport(), pageActive = true;
  let submergedCamera = false, action = 0, request = 0;

  const systemAllowsMotion = () => !reduced.matches && !connection?.saveData;
  const mayAnimate = () => systemAllowsMotion() && !submergedCamera && pageActive && !document.hidden && visible;

  // A single textured quad, sampled from the original Ocean surface render.
  // Two flowing samples fade into one another as their offsets wrap.
  // The existing surface texture moves continuously, with no added ripple pattern.
  function createSurface(scene, name) {
    const canvas = scene.canvas;
    if (innerWidth > 1000) { canvas.width = 1440; canvas.height = 900; }
    scene.triedWebGL = true;
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
    if (!gl) return null;
    const compile = (type, code) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      return shader;
    };
    const vertex = compile(gl.VERTEX_SHADER, `
      attribute vec2 position;
      varying vec2 uv;
      void main() {
        uv = vec2(position.x * .5 + .5, .5 - position.y * .5);
        gl_Position = vec4(position, 0., 1.);
      }`);
    const fragment = compile(gl.FRAGMENT_SHADER, `
      precision mediump float;
      uniform sampler2D plate;
      uniform float seconds;
      uniform float daylight;
      varying vec2 uv;
      float envelope(float phase) { return sin(phase * 3.14159265); }
      void main() {
        vec2 p = uv;
        float t = seconds;
        float ocean = smoothstep(.482, .57, p.y);
        float depth = max(.0, p.y - .465);
        float phase = fract(t / 4.5);
        float second = fract(phase + .5);
        vec2 flow = vec2(.024, .061) * ocean * depth;
        vec3 a = texture2D(plate, clamp(p - flow * (phase - .5), 0., 1.)).rgb;
        vec3 b = texture2D(plate, clamp(p - flow * (second - .5), 0., 1.)).rgb;
        float firstWeight = envelope(phase);
        float secondWeight = envelope(second);
        vec3 color = mix(a, b, secondWeight / (firstWeight + secondWeight));
        // Softly advect the cloud bank independently of the waves. The mask
        // fades before reaching the island and stars at the top of the scene.
        float sky = smoothstep(.12, .24, p.y) * (1. - smoothstep(.34, .37, p.y));
        sky *= smoothstep(.0, .10, p.x) * (1. - smoothstep(.90, 1., p.x));
        float cloud = fract(t / 37.);
        float cloud2 = fract(cloud + .5);
        vec3 skyA = texture2D(plate, p - vec2(.066 * (cloud - .5), 0.)).rgb;
        vec3 skyB = texture2D(plate, p - vec2(.066 * (cloud2 - .5), 0.)).rgb;
        vec3 drifting = mix(skyA, skyB, envelope(cloud2) / (envelope(cloud) + envelope(cloud2)));
        color = mix(color, drifting, sky * .85);
        float glow = exp(-18. * dot(p - vec2(.66, .40), p - vec2(.66, .40)));
        color += daylight * glow * (.014 + .012 * sin(t * .27)) * vec3(1., .7, .28);
        gl_FragColor = vec4(color, 1.);
      }`);
    const program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scene.poster);
    if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) return null;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform1i(gl.getUniformLocation(program, 'plate'), 0);
    gl.uniform1f(gl.getUniformLocation(program, 'daylight'), name === 'dawn' ? 1 : 0);
    const time = gl.getUniformLocation(program, 'seconds');
    return (seconds) => {
      gl.uniform1f(time, seconds);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      recordSurfaceFrame(canvas, 'webgl', seconds);
    };
  }

  function recordSurfaceFrame(canvas, renderer, seconds) {
    canvas.classList.add('is-playing');
    canvas.dataset.motionRenderer = renderer;
    canvas.dataset.motionTime = seconds.toFixed(3);
  }

  // A missing or lost WebGL context should not leave the hero frozen.
  // Paint the existing poster in shallow, progressively shifting water bands;
  // this needs neither a video download nor a media autoplay permission.
  function createSurfaceFallback(scene) {
    // A normal touch device has never requested WebGL. Paint directly into its
    // attached canvas rather than creating a detached 2D surface and replacing
    // its compositing layer during startup. A lost or already-typed canvas is
    // the exception: attach a fresh element before obtaining its context.
    let canvas = scene.canvas;
    if (scene.triedWebGL || scene.replaceCanvas) {
      const replacement = canvas.cloneNode(false);
      replacement.classList.remove('is-playing');
      delete replacement.dataset.motionRenderer;
      delete replacement.dataset.motionTime;
      canvas.replaceWith(replacement);
      canvas = scene.canvas = replacement;
      watchCanvas(scene, canvas);
      scene.triedWebGL = scene.replaceCanvas = false;
    }
    canvas.width = 960;
    canvas.height = 600;
    canvas.classList.remove('is-playing');
    delete canvas.dataset.motionRenderer;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx || !scene.poster.naturalWidth || !scene.poster.naturalHeight) return null;
    const { width, height } = canvas;
    // Resolve responsive-image density exactly once. In WebKit an image with a
    // width-based srcset can report density-corrected natural dimensions while
    // drawImage source rectangles address the physical decoded bitmap. A full
    // raster copy puts every later sample in one unambiguous pixel space.
    const water = document.createElement('canvas');
    water.width = width;
    water.height = height;
    const source = water.getContext('2d', { willReadFrequently: true });
    if (!source) return null;
    source.drawImage(scene.poster, 0, 0, width, height);
    // Some WebKit GPU/compositor configurations return a context that accepts
    // drawImage but paints an empty/black backing. Do not hide the only good
    // poster merely because a draw call did not throw. Probe the normalized
    // sky and nearby water before displaying the canvas, and periodically
    // thereafter to catch a lost backing even without a contextlost event.
    const raster = source.getImageData(0, 0, width, height);
    const regions = [.26, .63].map(y => [Math.round(width * .2), Math.round(height * y), Math.round(width * .6), 12]);
    const expected = regions.map(rect => source.getImageData(...rect).data);
    const energy = (pixels) => {
      let brightness = 0, opacity = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        brightness += pixels[i] + pixels[i + 1] + pixels[i + 2];
        opacity += pixels[i + 3];
      }
      return {value: brightness / (pixels.length * .75), alpha: opacity / (pixels.length / 4)};
    };
    const reference = expected.map(energy);
    if (reference.some(sample => sample.alpha < 250) || reference.every(sample => sample.value < 5)) {
      throw new Error('The poster has not painted yet');
    }
    const frameIsValid = () => regions.every((rect, index) => {
      const pixels = ctx.getImageData(...rect).data;
      const sample = energy(pixels);
      let difference = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        for (let c = 0; c < 3; c++) difference += Math.abs(pixels[i + c] - expected[index][i + c]);
      }
      return sample.alpha >= 250 && (reference[index].value < 8 || sample.value >= reference[index].value * .55)
        && difference / (pixels.length * .75) < (index === 0 ? 8 : 30);
    });
    const horizon = Math.round(height * .51);
    const bandHeight = 6;
    const inset = width * .033;
    const smooth = (v) => { const n = Math.max(0, Math.min(1, v)); return n * n * (3 - 2 * n); };
    const depthAt = (y) => Math.max(0, (y - horizon) / (height - horizon));
    let directCopy = false, lastValidation = -Infinity;
    const paint = (seconds) => {
      if (directCopy) ctx.putImageData(raster, 0, 0);
      else ctx.drawImage(water, 0, 0);
      const sourceY = (y) => {
        const depth = depthAt(y);
        return y + Math.sin(seconds * 2.1 - depth * 7) * 9 * smooth(depth) * Math.sin(Math.PI * depth);
      };
      for (let y = horizon; y < height; y += bandHeight) {
        const end = Math.min(y + bandHeight, height);
        const depth = depthAt(y);
        const amount = smooth(depth);
        const crop = inset * amount;
        const shiftX = Math.sin(seconds * 2.3 - depth * 9) * crop * .79;
        const startY = sourceY(y), endY = sourceY(end);
        ctx.drawImage(water, crop + shiftX, startY, width - 2 * crop, endY - startY, 0, y, width, end - y);
      }
    };
    return (seconds) => {
      paint(seconds);
      // Validate every initial frame while the browser promotes the canvas
      // layer; later a small readback only once in a while is enough.
      if (seconds < .45 || seconds - lastValidation >= 1.5) {
        if (!frameIsValid()) {
          // Try the unambiguous CPU copy once. If the bands still do not
          // composite correctly, leave the poster and CSS reflection visible.
          directCopy = true;
          paint(seconds);
          if (!frameIsValid()) throw new Error('The surface backing did not paint');
        }
        lastValidation = seconds;
      }
      recordSurfaceFrame(canvas, '2d', seconds);
    };
  }

  function cssSurface(scene) {
    scene.canvas.classList.remove('is-playing');
    scene.canvas.dataset.motionRenderer = 'css';
    delete scene.canvas.dataset.motionTime;
  }

  function watchCanvas(scene, canvas) {
    const lost = (event) => {
      event.preventDefault();
      if (scene.canvas !== canvas) return;
      cssSurface(scene);
      scene.useFallback = true;
      scene.replaceCanvas = true;
      scene.draw = undefined;
      // The CSS reflection continues even if memory pressure prevents another
      // canvas from being allocated. Resume on the next visible lifecycle.
      if (event.type === 'webglcontextlost') void playback();
    };
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('contextlost', lost);
    canvas.addEventListener('contextrestored', () => {
      if (scene.canvas === canvas) void playback();
    });
  }

  function register(node, name) {
    const poster = node.querySelector('.shore-image');
    const canvas = node.querySelector('.shore-motion');
    // Prefer a decoded image, but don't make decode() an unbounded gate:
    // Safari can wait for visibility/compositing after a responsive load.
    // CSS is already moving while either promise settles.
    const loaded = poster.complete ? Promise.resolve() : new Promise(resolve => {
      poster.addEventListener('load', resolve, { once: true });
      poster.addEventListener('error', resolve, { once: true });
    });
    const decoded = typeof poster.decode === 'function' ? Promise.resolve().then(() => poster.decode()).catch(() => loaded) : loaded;
    const ready = Promise.race([decoded, loaded.then(() => new Promise(resolve => setTimeout(resolve, 180)))]);
    const scene = { poster, canvas, ready, seconds: 0 };
    watchCanvas(scene, canvas);
    const retry = () => {
      if (active === name && scene.draw == null) void playback();
    };
    poster.addEventListener('load', retry);
    void decoded.then(retry);
    scenes.set(name, scene);
    return scene;
  }

  register(air.querySelector('[data-scene="dawn"]'), 'dawn');
  let motionFrame = 0, lastFrame = 0;
  function tick(timestamp) {
    motionFrame = 0;
    if (!mayAnimate()) {
      if (!systemAllowsMotion()) updateSystemMotion();
      return;
    }
    const scene = scenes.get(active);
    if (!scene.draw) return;
    if (!lastFrame || timestamp - lastFrame >= 32) {
      scene.seconds += lastFrame ? Math.min(.1, (timestamp - lastFrame) / 1000) : 0;
      lastFrame = timestamp;
      if (!drawFrame(scene)) return;
    }
    motionFrame = requestAnimationFrame(tick);
  }
  function drawFrame(scene) {
    try {
      scene.draw(scene.seconds);
      return true;
    } catch {
      // Some engines expose canvas but cannot composite it after a lifecycle
      // change. Keep the independently animated CSS surface in that case.
      cssSurface(scene);
      scene.draw = null;
      scene.useFallback = true;
      scene.replaceCanvas = true;
      return false;
    }
  }
  async function playback() {
    const allow = mayAnimate(), currentRequest = ++request;
    air.toggleAttribute('data-surface-running', allow);
    // CSS starts on first paint, even before this script is downloaded or the
    // image is decoded. Explicitly pause it only when lifecycle/accessibility
    // state requires that the surface be still.
    air.toggleAttribute('data-surface-paused', !allow);
    syncAmbient();
    if (motionFrame) cancelAnimationFrame(motionFrame);
    motionFrame = 0;
    lastFrame = 0;
    for (const { canvas } of scenes.values()) {
      if (!systemAllowsMotion()) canvas.classList.remove('is-playing');
    }
    if (!allow) return;
    const scene = scenes.get(active);
    await scene.ready;
    if (currentRequest !== request || !mayAnimate()) return;
    if (scene.draw == null) {
      try { scene.draw = preferCanvas2D || scene.useFallback ? null : createSurface(scene, active); }
      catch { scene.draw = null; }
      if (!scene.draw) {
        try { scene.draw = createSurfaceFallback(scene); }
        catch { scene.draw = null; }
      }
    }
    if (scene.draw && drawFrame(scene)) motionFrame = requestAnimationFrame(tick);
    else if (!scene.draw) cssSurface(scene);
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
    document.body.toggleAttribute('data-daybreak-ambient-on', running);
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
  let cameraTop = 0, cameraHeight = 0, cameraTravel = 1;
  let chromaticTimer = 0, previousScroll = scrollY, previousPaintTime = performance.now();
  function updateChromatic() {
    const now = performance.now(), delta = scrollY - previousScroll;
    const velocity = Math.min(16, Math.abs(delta) / Math.max(8, now - previousPaintTime) * 10);
    previousPaintTime = now;
    previousScroll = scrollY;
    if (!delta) return;
    const direction = delta > 0 ? -1 : 1;
    const mobile = innerWidth <= 1024;
    waterline.style.setProperty('--chromatic-face', `${direction * velocity * (mobile ? .45 : .7)}px`);
    waterline.style.setProperty('--chromatic-warm-shift', `${direction * velocity * (mobile ? 1.3 : 1.9)}px`);
    waterline.style.setProperty('--chromatic-cool-shift', `${direction * velocity * (mobile ? 2.2 : 3.6)}px`);
    waterline.classList.add('chromatic-scrolling');
    clearTimeout(chromaticTimer);
    chromaticTimer = setTimeout(() => waterline.classList.remove('chromatic-scrolling'), 180);
  }
  function measureCamera() {
    cameraTop = scrollY + waterline.getBoundingClientRect().top;
    cameraHeight = stage.offsetHeight;
    cameraTravel = Math.max(1, waterline.offsetHeight - cameraHeight);
  }
  function paintCamera() {
    paintQueued = 0;
    if (!waterline.hasAttribute('data-camera-motion')) return;
    const height = cameraHeight;
    const progress = clamp((scrollY - cameraTop) / cameraTravel);
    if (Math.abs(progress - lastProgress) < .0005 && height === lastStageHeight) return;
    lastProgress = progress;
    lastStageHeight = height;
    const p = ease(progress);
    const y = 110 - 128 * p;
    const swell = 1.4 + 1.8 * Math.sin(Math.PI * p);
    const points = Array.from({ length: 31 }, (_, i) => {
      const x = i * 100 / 30;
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
    if (progress < .9) updateChromatic();
    waterline.style.setProperty('--camera-copy-lift', `${(-height * .146 * ramp(progress, .27, .87)).toFixed(2)}px`);
    // Keep rendering until even the crest has left the stage.
    const below = points.every(([, depth]) => depth < 0);
    if (below !== submergedCamera) {
      submergedCamera = below;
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
      measureCamera();
      queueCameraPaint();
    } else {
      if (paintQueued) cancelAnimationFrame(paintQueued);
      paintQueued = 0;
      stage.removeAttribute('style');
      waterline.style.removeProperty('--camera-copy-lift');
      clearTimeout(chromaticTimer);
      waterline.classList.remove('chromatic-scrolling');
      submergedCamera = false;
      delete stage.dataset.cameraProgress;
    }
  }
  function syncVisibility(force = false) {
    const next = surfaceInViewport();
    if (!force && next === visible) return;
    visible = next;
    void playback();
  }
  const hasObserver = typeof IntersectionObserver === 'function';
  window.addEventListener('scroll', () => {
    queueCameraPaint();
    if (!hasObserver) syncVisibility();
  }, { passive: true });
  window.addEventListener('resize', () => { measureCamera(); queueCameraPaint(); syncVisibility(); }, { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(() => { measureCamera(); queueCameraPaint(); }).observe(waterline);
  skySwitch.hidden = false;
  syncCameraMode();
  async function selectSky(name, remember = false) {
    desired = name;
    const ticket = ++action;
    skySwitch.setAttribute('aria-busy', 'true');
    if (name === 'night' && !scenes.has(name)) {
      const node = night.content.firstElementChild.cloneNode(true);
      air.insertBefore(node, night);
      register(node, name);
    }
    await scenes.get(name).ready;
    if (ticket !== action) return;
    active = name;
    paintSky(name, remember);
    skySwitch.removeAttribute('aria-busy');
    void playback();
  }
  skySwitch.addEventListener('click', () => void selectSky(desired === 'dawn' ? 'night' : 'dawn', true));
  if (savedSky() === 'night') void selectSky('night');
  window.addEventListener('pageshow', (event) => {
    pageActive = true;
    if (event.persisted && savedSky() !== active) void selectSky(savedSky());
    syncVisibility(true);
  });
  window.addEventListener('pagehide', () => { pageActive = false; void playback(); });
  if (hasObserver) {
    // The observer pauses offscreen work; it is not a prerequisite to start.
    const surfaceObserver = new IntersectionObserver(() => syncVisibility());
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
    void playback();
  }
  watchQuery(reduced, updateSystemMotion);
  connection?.addEventListener?.('change', updateSystemMotion);
  document.addEventListener('visibilitychange', () => syncVisibility(true));
  syncVisibility(true);
} else if (skySwitch) {
  let theme = savedSky();
  paintSky(theme);
  skySwitch.hidden = false;
  skySwitch.addEventListener('click', () => {
    theme = theme === 'dawn' ? 'night' : 'dawn';
    paintSky(theme, true);
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) { theme = savedSky(); paintSky(theme); }
  });
}

// Selection stays local to the shelf. A sound plays only in response to a visitor's input.
const shelf = document.querySelector('[data-bookshelf]');
if (shelf) {
  const books = [...shelf.querySelectorAll('[data-book]')];
  const caption = shelf.querySelector('[data-book-caption]');
  const cover = shelf.querySelector('[data-book-cover]');
  const captionTitle = caption.querySelector('[data-caption-title]');
  const captionAuthor = caption.querySelector('[data-caption-author]');
  const captionStatus = caption.querySelector('[data-caption-status]');
  const coverTitle = cover.querySelector('[data-cover-title]');
  const coverAuthor = cover.querySelector('[data-cover-author]');
  const sound = document.querySelector('[data-book-sound]');
  let audio, coverAnimation;
  function selectBook(book) {
    for (const item of books) item.setAttribute('aria-pressed', String(item === book));
    captionTitle.textContent = coverTitle.textContent = book.dataset.title;
    captionAuthor.textContent = coverAuthor.textContent = book.dataset.author;
    captionStatus.textContent = book.dataset.status;
    cover.dataset.coverId = book.dataset.book;
    cover.style.setProperty('--book-color', book.dataset.color);
    cover.style.setProperty('--book-ink', book.dataset.ink);
    cover.style.setProperty('--book-accent', book.dataset.accent);
    if (cover.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      coverAnimation?.cancel();
      coverAnimation = cover.animate([
        { transform: 'translateY(14px) rotateY(-38deg) scale(.94)', opacity: .75 },
        { transform: 'none', opacity: 1 },
      ], { duration: 360, easing: 'cubic-bezier(.2,.8,.25,1)' });
    }
    if (sound.checked && 'AudioContext' in window) {
      try {
        audio ??= new AudioContext();
        void audio.resume();
        const oscillator = audio.createOscillator(), gain = audio.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(270, audio.currentTime);
        oscillator.frequency.exponentialRampToValueAtTime(125, audio.currentTime + .09);
        gain.gain.setValueAtTime(.035, audio.currentTime);
        gain.gain.exponentialRampToValueAtTime(.001, audio.currentTime + .11);
        oscillator.connect(gain).connect(audio.destination);
        oscillator.start();
        oscillator.stop(audio.currentTime + .12);
      } catch { /* The visual interaction works without audio. */ }
    }
  }
  for (const book of books) book.addEventListener('click', () => selectBook(book));
  shelf.addEventListener('keydown', (event) => {
    const index = books.indexOf(document.activeElement);
    if (index < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? books.length - 1
      : (index + (event.key === 'ArrowRight' ? 1 : -1) + books.length) % books.length;
    books[next].focus();
    selectBook(books[next]);
  });
}

// The figures are a native scroll-snap strip. Without this enhancement, the original links and swipe still work.
for (const gallery of document.querySelectorAll('.case-gallery')) {
  const strip = gallery.querySelector('.screen-strip');
  const controls = gallery.querySelector('.screen-controls');
  const slides = [...strip.querySelectorAll('[data-screen-slide]')];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const dialog = gallery.querySelector('.screen-lightbox');
  let opener;
  if (typeof dialog?.showModal === 'function') {
    gallery.addEventListener('click', event => {
      const link = event.target.closest('.screen-view');
      if (!link || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const source = link.querySelector('img'), img = new Image();
      img.alt = source.alt;
      img.src = link.href;
      dialog.querySelector('.screen-original').href = link.href;
      dialog.querySelector('.screen-lightbox-content').replaceChildren(img);
      dialog.querySelector('#screen-lightbox-caption').textContent = link.nextElementSibling.firstElementChild.textContent;
      opener = link;
      dialog.showModal();
      dialog.querySelector('[data-screen-close]').focus();
    });
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => {
      dialog.querySelector('.screen-lightbox-content').replaceChildren();
      opener?.focus({preventScroll: true});
    });
  }
  if (!controls || slides.length < 2) continue;
  const thumbnails = [...controls.querySelectorAll('[data-screen-to]')];
  const steppers = [...controls.querySelectorAll('[data-screen-step]')];
  const counter = controls.querySelector('output');
  let at = 0, pending = null, timeout;
  const sync = (index) => {
    at = index;
    if (counter.value !== at + 1 + ' / ' + slides.length) counter.value = at + 1 + ' / ' + slides.length;
    thumbnails.forEach((button, i) => {
      if (i === at) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    });
    steppers[0].setAttribute('aria-disabled', String(at === 0));
    steppers[1].setAttribute('aria-disabled', String(at === slides.length - 1));
    slides.forEach((slide, i) => {
      // Don’t drop focus while the user is operating an image; only expose the current slide in the tab sequence.
      const view = slide.querySelector('.screen-view');
      view.tabIndex = i === at || document.activeElement === view ? 0 : -1;
    });
  };
  const measure = () => Math.min(slides.length - 1, Math.max(0, Math.round(strip.scrollLeft / strip.clientWidth)));
  const settle = () => {
    clearTimeout(timeout);
    pending = null;
    if (strip.clientWidth) sync(measure());
  };
  const move = index => {
    const target = Math.max(0, Math.min(slides.length - 1, index));
    if (target === (pending ?? at)) return;
    pending = target;
    strip.scrollTo({left: target * strip.clientWidth, behavior: calm.matches ? 'instant' : 'smooth'});
    clearTimeout(timeout);
    timeout = setTimeout(settle, 450);
  };
  strip.addEventListener('scroll', () => {
    clearTimeout(timeout);
    timeout = setTimeout(settle, 110);
  }, {passive: true});
  strip.addEventListener('scrollend', settle);
  controls.addEventListener('click', event => {
    const picker = event.target.closest('[data-screen-to]');
    const stepper = event.target.closest('[data-screen-step]');
    if (picker) move(Number(picker.dataset.screenTo));
    if (stepper && stepper.getAttribute('aria-disabled') !== 'true') move((pending ?? at) + Number(stepper.dataset.screenStep));
  });
  strip.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? slides.length - 1
      : (pending ?? at) + (event.key === 'ArrowLeft' ? -1 : 1);
    if (event.target !== strip) strip.focus({preventScroll: true});
    move(next);
  });
  sync(0);
  gallery.dataset.galleryReady = '';
  controls.hidden = false;
}

// The section bar's bead sits behind the section being read, and stays away while the page is still at the surface.
const sectionNav = document.querySelector('.site-bar nav');
if (sectionNav) {
  const bead = sectionNav.querySelector('.site-bar-bead');
  const links = [...sectionNav.querySelectorAll('a')];
  let current = links.find((link) => link.hasAttribute('aria-current'));
  const place = () => {
    if (!current) return;
    bead.style.setProperty('--bead-x', current.offsetLeft + 'px');
    bead.style.setProperty('--bead-w', current.offsetWidth + 'px');
  };
  const mark = (link) => {
    if (link === current) return;
    const appearing = !current;
    current?.removeAttribute('aria-current');
    current = link;
    if (appearing) bead.style.transition = 'none';
    place();
    if (appearing) { void bead.offsetWidth; bead.style.transition = ''; }
    current?.setAttribute('aria-current', 'location');
    sectionNav.dataset.bead = current ? 'on' : 'off';
  };
  place();
  sectionNav.dataset.bead = current ? 'on' : 'off';
  if ('ResizeObserver' in window) new ResizeObserver(place).observe(sectionNav);
  else window.addEventListener('resize', place);
  const targets = new Map(links.filter((link) => link.hash && link.pathname === location.pathname)
    .map((link) => [document.querySelector(link.hash), link]).filter(([section]) => section));
  if (targets.size && typeof IntersectionObserver === 'function') {
    const last = [...targets.keys()].pop();
    if (shore) targets.set(shore, undefined);
    const order = [...targets.keys()].sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
    const held = new Set();
    let ended = false, reading, asked = 0;
    const settle = () => {
      const section = ended ? last : order.filter((each) => held.has(each)).pop();
      if (section) mark(targets.get(section));
    };
    // What lies on one line across the page is being read. The line is close under the bar, where a section arrives when
    // its link is pressed: on a tall window, any lower and it would already lie on the next one.
    const watch = () => {
      reading?.disconnect();
      held.clear();
      const line = Math.round(Math.min(innerHeight * .38, sectionNav.getBoundingClientRect().bottom + 160));
      reading = new IntersectionObserver((entries) => {
        for (const entry of entries) held[entry.isIntersecting ? 'add' : 'delete'](entry.target);
        settle();
      }, { rootMargin: `${-line}px 0px ${line + 1 - innerHeight}px 0px` });
      for (const section of order) reading.observe(section);
    };
    watch();
    window.addEventListener('resize', () => { cancelAnimationFrame(asked); asked = requestAnimationFrame(watch); });
    // At the end of the page the last section may be too short to reach the line.
    new IntersectionObserver((entries) => {
      ended = entries.pop().intersectionRatio >= .99;
      settle();
    }, { threshold: .99 }).observe(last);
  }
}

// The diver under the home page is a picture behind the words: fetched once everything else has settled.
if (document.querySelector('.daybreak-reading')) addEventListener('load', () => (window.requestIdleCallback ?? setTimeout)(() => import('./under-page.js'), { timeout: 6000 }));
