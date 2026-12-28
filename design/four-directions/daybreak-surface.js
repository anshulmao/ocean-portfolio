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
function rememberSky(name) {
  try { sessionStorage.setItem(themeKey, name); } catch { /* Private browsing may block storage. */ }
}
function paintSky(name, remember = false) {
  document.body.dataset.daybreakSky = name === 'night' ? 'night' : 'day';
  skySwitch?.setAttribute('aria-checked', String(name === 'night'));
  if (remember) rememberSky(name);
}
// A single same-document theme transition wraps a synchronous palette commit.
// Only explicit input animates; restoration and reduced-motion paint directly.
const spillRoot = document.documentElement;
const spillReduced = matchMedia('(prefers-reduced-motion: reduce)');
let spillTicket = 0, runningSpill, fallbackSpill;
function clearSpill() {
  const wasSpilling = spillRoot.hasAttribute('data-theme-spill');
  spillRoot.removeAttribute('data-theme-spill');
  spillRoot.style.removeProperty('--spill-origin');
  spillRoot.style.removeProperty('--spill-radius');
  if (wasSpilling) document.dispatchEvent(new Event('daybreak-theme-spill'));
}
function finishSpill() {
  ++spillTicket;
  runningSpill?.skipTransition();
  runningSpill = undefined;
  fallbackSpill?.remove();
  fallbackSpill = undefined;
  clearSpill();
}
function revealSky(commit, animate, valid = () => true) {
  // Supersede rather than queue an old colour. Native skipTransition can
  // still invoke its callback, so every commit also checks its token.
  finishSpill();
  const ticket = spillTicket;
  if (!valid()) return;
  let committed = false;
  const apply = () => {
    if (ticket !== spillTicket || committed || !valid()) return;
    committed = true;
    commit();
  };
  if (!animate || spillReduced.matches || navigator.connection?.saveData || document.hidden || !skySwitch) {
    apply();
    return;
  }
  const box = skySwitch.getBoundingClientRect();
  const x = box.left + box.width / 2, y = box.top + box.height / 2;
  const radius = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))) + 2;
  spillRoot.style.setProperty('--spill-origin', `${x}px ${y}px`);
  spillRoot.style.setProperty('--spill-radius', `${radius}px`);
  const clean = () => {
    if (ticket !== spillTicket) return;
    runningSpill = undefined;
    fallbackSpill?.remove();
    fallbackSpill = undefined;
    clearSpill();
  };
  const startWash = () => {
    if (ticket !== spillTicket || !valid()) return;
    if (spillReduced.matches || document.hidden) { apply(); clean(); return; }
    spillRoot.dataset.themeSpill = 'fallback';
    document.dispatchEvent(new Event('daybreak-theme-spill'));
    apply();
    const wash = document.createElement('i');
    wash.className = 'daybreak-theme-wash';
    wash.setAttribute('aria-hidden','true');
    document.body.append(wash);
    fallbackSpill = wash;
    wash.addEventListener('animationend', clean, {once: true});
    setTimeout(clean, 800);
  };
  // The bookshelf combines cover transforms, filters and overlapping composited
  // layers. The full-root theme transition repeatedly failed on 430px
  // WebKit CI, though local controls passed. Use the same origin-based wash on
  // this surface, without allocating a root snapshot; keep native paint for
  // other surfaces and avoid relying on user-agent detection.
  const snapshotSafe = !document.querySelector('[data-bookshelf]');
  if (snapshotSafe && typeof document.startViewTransition === 'function' && CSS.supports('selector(::view-transition-new(root))')) {
    spillRoot.dataset.themeSpill = 'native';
    // During the snapshot reveal, leave the already-painted water in place
    // and pause canvas work. It resumes exactly once after the effect.
    document.dispatchEvent(new Event('daybreak-theme-spill'));
    try {
      const transition = document.startViewTransition(apply);
      runningSpill = transition;
      let snapshotFailed = false, handled = false;
      void transition.ready.catch(() => { snapshotFailed = true; });
      void transition.updateCallbackDone.catch(apply);
      const done = () => {
        if (ticket !== spillTicket || handled) return;
        handled = true;
        runningSpill = undefined;
        if (snapshotFailed) startWash();
        else clean();
      };
      void transition.finished.then(done, () => { apply(); done(); });
      // A stalled or backgrounded snapshot must not trap the palette or
      // the live surface. Settle without motion rather than replaying it.
      setTimeout(() => {
        if (ticket !== spillTicket || handled) return;
        handled = true;
        transition.skipTransition();
        apply();
        clean();
      }, 1800);
      return;
    } catch { /* Older implementations may throw before taking a snapshot. */ }
  }
  // Unsupported engines commit once and show a lightweight expanding accent
  // wash, rather than cloning the page or painting a giant bitmap.
  startWash();
}
spillReduced.addEventListener?.('change', (event) => {
  if (!event.matches) return;
  if (runningSpill) runningSpill.skipTransition();
  else if (fallbackSpill) finishSpill();
});
window.addEventListener('pagehide', finishSpill);
// A hidden document or changing viewport must not hold a stale snapshot.
window.addEventListener('resize', () => { if (runningSpill) runningSpill.skipTransition(); }, {passive:true});

if (shore && skySwitch && air && ambient) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const connection = navigator.connection;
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
  const mayAnimate = () => systemAllowsMotion() && spillRoot.dataset.themeSpill !== 'native' && !submergedCamera && pageActive && !document.hidden && visible;

  // Where the sea meets the sky in each picture, as a share of its height.
  const horizonOf = (poster) => poster.naturalHeight > poster.naturalWidth ? .608 : .466;

  // Paint a moving surface over the original photograph's water only. The
  // actual sky and island remain the unfiltered poster, at full resolution.
  function createSurface(scene) {
    const canvas = scene.canvas, poster = scene.poster;
    if (!poster.naturalWidth) return null;
    scene.triedWebGL = true;
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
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
      uniform vec4 cover;
      varying vec2 uv;
      void main() {
        uv = vec2(position.x * .5 + .5, .5 - position.y * .5) * cover.xy + cover.zw;
        gl_Position = vec4(position, 0., 1.);
      }`);
    const fragment = compile(gl.FRAGMENT_SHADER, `
      #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
      #else
      precision mediump float;
      #endif
      uniform sampler2D plate;
      uniform float seconds;
      uniform float horizon;
      uniform float aspect;
      uniform float night;
      varying vec2 uv;
      void main() {
        float d = uv.y - horizon;
        if (d <= .014) {
          gl_FragColor = vec4(0.);
          return;
        }
        // Keep the far shoreline intact, then gradually introduce moving water.
        // Premultiplication is essential: Safari may composite the transparent
        // canvas differently from the still poster at this exact transition.
        float water = smoothstep(.014, .105, d);
        float distance = .82 / (d + .125);
        vec2 plane = vec2((uv.x - .5) * aspect * distance, distance);
        float t = seconds;
        // Frequencies live on a projected plane, so curved crests travel
        // toward the lens and naturally spread out in the foreground.
        float swell = dot(plane, vec2(.95, 8.2)) + t * 2.55 + .70 * sin(plane.x * 1.9);
        float crossSwell = dot(plane, vec2(-3.0, 16.8)) + t * 3.38 + .48 * sin(plane.x * 3.1 + t * .25);
        float ripple = dot(plane, vec2(7.5, 29.)) + t * 5.4;
        vec3 waves = vec3(sin(swell), sin(crossSwell), sin(ripple));
        vec3 slopes = vec3(cos(swell), cos(crossSwell), cos(ripple));
        float height = dot(waves, vec3(.60, .30, .10));
        float tilt = dot(slopes, vec3(.57, .29, .14));
        float footprint = (d + .125) / distance;
        float edge = smoothstep(0., .055, uv.x) * smoothstep(0., .055, 1. - uv.x);
        vec2 shift = (d + .125) * water * vec2((waves.y + waves.z * .35) * .018 * edge, height * .046);
        // Two offset cycles advect the photographed water texture continuously.
        // Each reset is hidden by the other sample; reflections stay anchored
        // to the lighting in the original shot rather than sliding with the sky.
        float phase = fract(t * .31);
        vec2 flow = vec2(-.022 * edge, -.12) * footprint * water;
        vec2 a = uv + shift + flow * (phase - .5);
        vec2 b = uv + shift + flow * (fract(phase + .5) - .5);
        a.y = max(a.y, horizon + .014);
        b.y = max(b.y, horizon + .014);
        vec3 color = mix(texture2D(plate, a).rgb, texture2D(plate, b).rgb, abs(phase * 2. - 1.));
        // Facing slopes pick up long, broken highlights; the back of the
        // same moving crest rolls into shadow. No independent shimmer layer.
        float crest = smoothstep(.28, .92, tilt);
        float trough = smoothstep(.28, .93, -tilt);
        float contrast = smoothstep(.025, .18, d);
        float pool = mix(.5 + .5 * smoothstep(.20, .71, uv.x), .38 + .62 * smoothstep(.08, .32, d), night);
        vec3 reflection = mix(vec3(.16, .107, .057), vec3(.016, .060, .078), night);
        color *= 1. + contrast * (.14 * crest - .18 * trough);
        color += reflection * crest * (.66 + waves.z * .34) * pool * contrast;
        gl_FragColor = vec4(clamp(color, 0., 1.) * water, water);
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
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, poster);
    if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) return null;
    gl.uniform1i(gl.getUniformLocation(program, 'plate'), 0);
    gl.uniform1f(gl.getUniformLocation(program, 'horizon'), horizonOf(poster));
    gl.uniform1f(gl.getUniformLocation(program, 'night'), poster.closest('[data-scene]').dataset.scene === 'night' ? 1 : 0);
    const time = gl.getUniformLocation(program, 'seconds');
    const aspect = gl.getUniformLocation(program, 'aspect');
    const cover = gl.getUniformLocation(program, 'cover');
    // Bound pixel work irrespective of device scale. The original poster
    // still supplies the full-resolution skyline during normal playback.
    const fit = () => {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      const density = Math.min(devicePixelRatio || 1, 1.24, Math.sqrt(880000 / (w * h)));
      const width = Math.round(w * density), height = Math.round(h * density);
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
      const picture = poster.naturalWidth / poster.naturalHeight, screen = w / h;
      const x = Math.min(1, screen / picture), y = Math.min(1, picture / screen);
      const [left, top] = getComputedStyle(poster).objectPosition.split(' ').map(v => (parseFloat(v) || 0) / 100);
      gl.uniform4f(cover, x, y, (1 - x) * left, (1 - y) * (top ?? .5));
      gl.uniform1f(aspect, picture);
      scene.needsFit = false;
    };
    const paint = (seconds) => {
      if (scene.needsFit) fit();
      gl.uniform1f(time, seconds);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    // Probe near water before allowing a compositor to cover the poster.
    fit();
    paint(0);
    const pixel = new Uint8Array(4);
    gl.readPixels(canvas.width >> 1, Math.round(canvas.height * .12), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    if (pixel[3] < 200 || pixel[0] + pixel[1] + pixel[2] === 0) return null;
    return (seconds) => {
      paint(seconds);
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
    // Paint into the attached canvas where it has never held another context.
    // A lost or already-typed canvas is the exception: attach a fresh element.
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
    if (!scene.poster.naturalWidth) return null;
    const tall = scene.poster.naturalHeight > scene.poster.naturalWidth;
    canvas.width = tall ? 540 : 800;
    canvas.height = Math.round(canvas.width * scene.poster.naturalHeight / scene.poster.naturalWidth);
    canvas.classList.remove('is-playing');
    delete canvas.dataset.motionRenderer;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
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
    const horizon = Math.round(height * (horizonOf(scene.poster) + .014));
    const feather = ctx.createLinearGradient(0, horizon, 0, horizon + height * .091);
    // Mirror the GPU fade in premultiplied 2D space. The poster supplies the
    // sky and the far shoreline in either renderer, including after resizing.
    for (const [at, alpha] of [[0,0],[.125,.043],[.25,.156],[.5,.5],[.75,.844],[.875,.957],[1,1]]) {
      feather.addColorStop(at, `rgba(0,0,0,${alpha})`);
    }
    const bandHeight = 8;
    const inset = width * .022;
    const smooth = (v) => { const n = Math.max(0, Math.min(1, v)); return n * n * (3 - 2 * n); };
    const distanceAt = (y) => .82 / (Math.max(0, y - horizon) / height + .125);
    const depthAt = (y) => Math.max(0, (y - horizon) / (height - horizon));
    let directCopy = false, lastValidation = -Infinity, lastProbe, lastMotion = 0;
    const probeY = Math.round(height * .84), probeW = Math.round(width * .45);
    const paint = (seconds) => {
      if (directCopy) ctx.putImageData(raster, 0, 0);
      else ctx.drawImage(water, 0, 0);
      const sourceY = (y) => {
        const depth = depthAt(y), z = distanceAt(y);
        const wave = .68 * Math.sin(z * 8.2 + seconds * 2.55) + .32 * Math.sin(z * 16.8 + seconds * 3.38);
        return Math.max(horizon, Math.min(height, y + wave * height * .014 * smooth(depth * 2.8) * (1 - depth ** 12)));
      };
      let startY = sourceY(horizon);
      for (let y = horizon; y < height; y += bandHeight) {
        const end = Math.min(y + bandHeight, height);
        const depth = depthAt(y);
        const crop = inset * smooth(depth * 2);
        const shiftX = Math.sin(distanceAt(y) * 11.7 + seconds * 3.1) * crop * .64;
        const endY = Math.max(startY + .01, sourceY(end));
        ctx.drawImage(water, crop + shiftX, startY, width - 2 * crop, endY - startY, 0, y, width, end - y);
        startY = endY;
      }
    };
    return (seconds) => {
      paint(seconds);
      // Validate promotion, then probe infrequently. A live clock is not
      // evidence of moving pixels if the browser has frozen the backing.
      if (seconds < .5 || seconds - lastValidation >= 1.5) {
        if (!frameIsValid()) {
          directCopy = true;
          paint(seconds);
          if (!frameIsValid()) throw new Error('The surface backing did not paint');
        }
        const probe = ctx.getImageData(Math.round(width * .22), probeY, probeW, 2).data;
        if (!lastProbe || probe.some((value, i) => value !== lastProbe[i])) lastMotion = seconds;
        else if (seconds - lastMotion > .32) throw new Error('The surface backing stopped moving');
        lastProbe = probe;
        lastValidation = seconds;
      }
      ctx.globalCompositeOperation = 'destination-in';
      ctx.fillStyle = feather;
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'source-over';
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
    const scene = { poster, canvas, ready, seconds: 0, needsFit: true };
    watchCanvas(scene, canvas);
    const retry = () => {
      if (active === name && scene.draw == null) void playback();
    };
    // Turning the screen swaps the picture: draw from the new one.
    poster.addEventListener('load', () => {
      // A rotation or responsive source swap invalidates the old texture.
      // Keep the newly decoded poster visible until the matching frame is ready.
      scene.canvas.classList.remove('is-playing');
      delete scene.canvas.dataset.motionTime;
      scene.draw = undefined;
      retry();
    });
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
    const interval = scene.canvas.dataset.motionRenderer === '2d' ? 41 : 32;
    if (!lastFrame || timestamp - lastFrame >= interval) {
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
      try { scene.draw = scene.useFallback ? null : createSurface(scene); }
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
  // The traveling optical feather and camera motion share scroll progress.
  const stage = waterline.querySelector('.daybreak-camera');
  const clamp = (value) => Math.max(0, Math.min(1, value));
  const ease = (value) => { const t = clamp(value); return t * t * (3 - 2 * t); };
  const ramp = (value, start, end) => ease((value - start) / (end - start));
  let paintQueued = 0, lastProgress = -1, lastStageHeight = 0;
  let cameraTop = 0, cameraHeight = 0, cameraTravel = 1;
  let chromaticTimer = 0, previousScroll = scrollY, previousPaintTime = performance.now();
  // Only an explicit activation of the hint runs a guided scroll. Ordinary
  // scrolling still drives the same reversible camera, and can interrupt it.
  const scrollHint = shore.querySelector('.shore-scroll');
  let hintFrame = 0;
  function cancelHint() {
    if (hintFrame) cancelAnimationFrame(hintFrame);
    hintFrame = 0;
  }
  // A keyboard or assistive-tech activation elsewhere can arrive without
  // pointerdown. Never let the guided descent reclaim scroll or focus.
  document.addEventListener('click', cancelHint, true);
  scrollHint?.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
      || !systemAllowsMotion() || !waterline.hasAttribute('data-camera-motion')) return;
    const about = document.getElementById('about');
    if (!about) return;
    const start = scrollY;
    const inset = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const travel = about.getBoundingClientRect().top - inset;
    if (travel <= 0) return;
    event.preventDefault();
    cancelHint();
    const keyboard = event.detail === 0;
    const duration = 1640;
    let started;
    function move(now) {
      started ??= now;
      const elapsed = clamp((now - started) / duration);
      scrollTo({ top: start + travel * ease(elapsed), behavior: 'instant' });
      if (elapsed < 1) {
        hintFrame = requestAnimationFrame(move);
      } else {
        hintFrame = 0;
        if (location.hash !== '#about') history.pushState(history.state, '', '#about');
        about.toggleAttribute('data-keyboard-arrival', keyboard);
        about.focus({ preventScroll: true });
      }
    }
    hintFrame = requestAnimationFrame(move);
  });
  for (const event of ['wheel', 'touchstart', 'pointerdown']) {
    window.addEventListener(event, cancelHint, { passive: true });
  }
  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Escape', 'Tab'].includes(event.key)) cancelHint();
  });
  window.addEventListener('popstate', cancelHint);
  window.addEventListener('pagehide', cancelHint);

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
    // Keep the water broad enough to blend both moving images, then finish
    // by revealing the real background behind the pinned stage.
    const feather = 17 * ramp(progress, .02, .23);
    const featherStart = y - feather;
    const featherEnd = y + feather * .6;
    const paper = ramp(progress, .56, 1);
    const airFade = ramp(progress, .005, .12);
    const change = {
      '--camera-lift': `${(-height * (.69 * p)).toFixed(2)}px`,
      '--camera-pitch': `${(8.5 * p).toFixed(2)}deg`,
      '--camera-near': (1 + p * .19).toFixed(4),
      '--camera-air-feather': `${(airFade * 18).toFixed(2)}%`,
      '--camera-air-end': (1 - airFade).toFixed(4),
      '--camera-feather-start': `${featherStart.toFixed(2)}%`,
      '--camera-feather-end': `${Math.max(featherStart + 1, featherEnd).toFixed(2)}%`,
      '--camera-fade-span': `${(paper * 72).toFixed(2)}%`,
      '--camera-fade-end': (1 - paper).toFixed(4),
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
      '--camera-paper': paper.toFixed(4),
    };
    for (const [property, value] of Object.entries(change)) stage.style.setProperty(property, value);
    stage.dataset.cameraProgress = progress.toFixed(3);
    if (progress < .9) updateChromatic();
    waterline.style.setProperty('--camera-copy-lift', `${(-height * .146 * ramp(progress, .27, .87)).toFixed(2)}px`);
    // Keep the living surface rendering until even the feather has passed
    // above the frame. The 2° incline needs a few extra percentage points.
    const below = featherEnd < -3;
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
  window.addEventListener('resize', () => {
    for (const scene of scenes.values()) scene.needsFit = true;
    measureCamera();
    queueCameraPaint();
    syncVisibility();
  }, { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(() => { measureCamera(); queueCameraPaint(); }).observe(waterline);
  skySwitch.hidden = false;
  syncCameraMode();
  async function selectSky(name, remember = false) {
    desired = name;
    // Keep the user's latest selection even if they navigate while the
    // alternate poster is loading or its snapshot has not painted yet.
    if (remember) rememberSky(name);
    const ticket = ++action;
    // Cancel the old visual immediately; the new request owns the palette.
    if (remember) finishSpill();
    skySwitch.setAttribute('aria-busy', 'true');
    if (name === 'night' && !scenes.has(name)) {
      const node = night.content.firstElementChild.cloneNode(true);
      air.insertBefore(node, night);
      register(node, name);
    }
    // The reading area needs its palette immediately; no need to wait for
    // decoding a hero poster wholly outside the viewport. Playback still
    // awaits the poster if the visitor returns to the surface.
    if (surfaceInViewport() && !submergedCamera) await scenes.get(name).ready;
    if (ticket !== action) return;
    const changed = active !== name;
    revealSky(() => {
      active = name;
      paintSky(name, remember);
      skySwitch.removeAttribute('aria-busy');
      void playback();
    }, remember && changed, () => ticket === action);
  }
  skySwitch.addEventListener('click', () => void selectSky(desired === 'dawn' ? 'night' : 'dawn', true));
  if (savedSky() === 'night') void selectSky('night');
  window.addEventListener('pageshow', (event) => {
    pageActive = true;
    if (event.persisted && (savedSky() !== active || skySwitch.hasAttribute('aria-busy'))) void selectSky(savedSky());
    syncVisibility(true);
  });
  window.addEventListener('pagehide', () => { pageActive = false; void playback(); });
  if (hasObserver) {
    // The observer pauses offscreen work; it is not a prerequisite to start.
    const surfaceObserver = new IntersectionObserver(() => syncVisibility());
    surfaceObserver.observe(shore);
    const pendingEntries = new Map();
    const finishEntry = (part) => {
      const end = pendingEntries.get(part);
      if (end) {
        part.removeEventListener('animationend',end);
        part.removeEventListener('animationcancel',end);
      }
      part.removeAttribute('data-entering');
      pendingEntries.delete(part);
    };
    const reading = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const part = entry.target;
        reading.unobserve(part);
        if (part.hasAttribute('data-arrived')) continue;
        part.dataset.arrived = '';
        if (systemAllowsMotion()) {
          const track = part.dataset.drift === 'track';
          const lastBubble = track ? part.querySelector('.dv-track-dot i:last-of-type') : null;
          const end = event => {
            if (track ? (lastBubble ? event.target === lastBubble && event.animationName === 'bubble-rise' : event.animationName === 'daybreak-track-bloom')
              : event.target === part && /^daybreak-(lift|card-arrive|role-arrive|contact-arrive|portrait)$/.test(event.animationName)) finishEntry(part);
          };
          pendingEntries.set(part,end);
          part.addEventListener('animationend',end);
          part.addEventListener('animationcancel',end);
          part.dataset.entering = '';
          // Retire on the actual animation's completion, not a wall-clock
          // timer that might elapse before a slow browser paints its frame.
        }
        part.removeAttribute('data-entry-pending');
      }
    }, { rootMargin: '0px 0px 12px 0px', threshold: 0 });
    // Do not dim or translate content that may already have been painted at
    // startup (including BFCache/restored scroll and fragment navigation).
    // Prepare only below-viewport reading units before observing them.
    const parts = [...document.querySelectorAll('[data-drift]')].map(part =>
      [part, part.getBoundingClientRect().top]);
    for (const [part, top] of parts) {
      if (!systemAllowsMotion() || top <= innerHeight + 12) part.dataset.arrived = '';
      else { part.dataset.entryPending = ''; reading.observe(part); }
    }
    // A tab or a fragment can reach a link before the observer's first
    // frame. Keep its focus outline stationary, including on a return visit.
    document.addEventListener('focusin', event => {
      const part = event.target.closest?.('[data-drift]');
      if (!part || part.dataset.drift === 'track' || !part.matches('[data-entry-pending],[data-entering]')) return;
      reading.unobserve(part);
      part.dataset.arrived = '';
      part.removeAttribute('data-entry-pending');
      finishEntry(part);
    });
    // Motion disabled mid-entry must settle immediately, with no later replay.
    const settleEntries = () => {
      if (systemAllowsMotion()) return;
      reading.disconnect();
      for (const part of document.querySelectorAll('[data-entry-pending]')) {
        part.removeAttribute('data-entry-pending');
        part.dataset.arrived = '';
      }
      for (const part of pendingEntries.keys()) finishEntry(part);
    };
    watchQuery(reduced, settleEntries);
    connection?.addEventListener?.('change', settleEntries);
  }
  function updateSystemMotion() {
    if (!systemAllowsMotion()) cancelHint();
    syncCameraMode();
    void playback();
  }
  watchQuery(reduced, updateSystemMotion);
  connection?.addEventListener?.('change', updateSystemMotion);
  document.addEventListener('visibilitychange', () => syncVisibility(true));
  document.addEventListener('daybreak-theme-spill', () => void playback());
  syncVisibility(true);
} else if (skySwitch) {
  let theme = savedSky();
  paintSky(theme);
  skySwitch.hidden = false;
  skySwitch.addEventListener('click', () => {
    theme = theme === 'dawn' ? 'night' : 'dawn';
    const next = theme;
    rememberSky(next);
    const changed = document.body.dataset.daybreakSky !== (next === 'night' ? 'night' : 'day');
    revealSky(() => paintSky(next, true), changed);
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
  const shelfSelections = [...shelf.querySelectorAll('[data-shelf-selection]')];
  let audio, coverAnimation;
  const settleCover = () => {
    coverAnimation?.cancel();
    coverAnimation = undefined;
  };
  spillReduced.addEventListener?.('change', settleCover);
  document.addEventListener('daybreak-theme-spill', settleCover);
  // A quick departure after choosing a book can leave both effects running.
  // Release them on pagehide and let a restored shelf start fresh on the next selection.
  window.addEventListener('pagehide', () => {
    settleCover();
    if (audio && audio.state !== 'closed') void audio.close().catch(() => {});
    audio = undefined;
  });
  function selectBook(book) {
    if (book.getAttribute('aria-pressed') === 'true') return;
    for (const item of books) item.setAttribute('aria-pressed', String(item === book));
    for (const selection of shelfSelections) {
      const active = selection.closest('.daybreak-shelf-group') === book.closest('.daybreak-shelf-group');
      selection.toggleAttribute('data-active', active);
      if (active) {
        selection.querySelector('[data-shelf-selection-title]').textContent = book.dataset.title;
        selection.querySelector('[data-shelf-selection-author]').textContent = book.dataset.author;
      }
    }
    captionTitle.textContent = coverTitle.textContent = book.dataset.title;
    captionAuthor.textContent = coverAuthor.textContent = book.dataset.author;
    captionStatus.textContent = book.dataset.status;
    cover.dataset.coverId = book.dataset.book;
    cover.style.setProperty('--book-color', book.dataset.color);
    cover.style.setProperty('--book-ink', book.dataset.ink);
    cover.style.setProperty('--book-accent', book.dataset.accent);
    // Each spine follows its own selection. The preview has one hinge:
    // rapid arrow presses change the book without rewinding that hinge.
    if (cover.animate && !spillReduced.matches && !navigator.connection?.saveData &&
        (!coverAnimation || coverAnimation.playState === 'finished')) {
      coverAnimation = cover.animate([
        { transform: 'rotateY(-24deg)' },
        { transform: 'rotateY(0deg)' },
      ], { duration: 360, easing: 'cubic-bezier(.22,.8,.2,1)' });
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

// Keep original links/lightbox on every picture. Multi-image cases progressively enhance to the shared coverflow.
for (const gallery of document.querySelectorAll('.case-gallery')) {
  const strip = gallery.querySelector('.screen-strip');
  const controls = gallery.querySelector('.screen-controls');
  const slides = [...strip.querySelectorAll('[data-screen-slide]')];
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
      dialog.querySelector('[data-screen-caption], #screen-lightbox-caption').textContent = link.nextElementSibling.firstElementChild.textContent;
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
  // The native figures are
  // still readable if a script or network request is unavailable.
  void import('/coverflow.js').then(({mountCoverflow}) => {
    mountCoverflow({track:strip, slides,
      steppers:[...controls.querySelectorAll('[data-screen-step]')],counter:controls.querySelector('output'),viewSelector:'.screen-view'});
    gallery.dataset.galleryReady = '';
    controls.hidden = false;
  }).catch(() => {});

}

// Fragment focus is native. Only keyboard activation adds a visible cue at About.
const about = document.getElementById('about');
const aboutArrivalKey = 'daybreak:about-keyboard-arrival';
if (about && location.hash === '#about') {
  try {
    const arrival = Number(sessionStorage.getItem(aboutArrivalKey));
    sessionStorage.removeItem(aboutArrivalKey);
    if (Date.now() - arrival < 10000) about.setAttribute('data-keyboard-arrival', '');
  } catch { /* Storage can be unavailable in private browsing. */ }
}
document.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest?.('a[href="#about"], a[href="/#about"]');
  if (!link) return;
  const keyboard = event.detail === 0;
  if (about && link.pathname === location.pathname) {
    about.toggleAttribute('data-keyboard-arrival', keyboard);
    return;
  }
  try {
    if (keyboard) sessionStorage.setItem(aboutArrivalKey, String(Date.now()));
    else sessionStorage.removeItem(aboutArrivalKey);
  } catch { /* Keep fragment navigation functional without storage. */ }
});

// The section bar's bead sits behind the section being read, and stays away while the page is still at the surface.
const sectionNav = document.querySelector('.site-bar nav');
if (sectionNav) {
  const bead = sectionNav.querySelector('.site-bar-bead');
  const links = [...sectionNav.querySelectorAll('a')];
  let current = links.find((link) => link.hasAttribute('aria-current'));
  const isClipped = (link) => {
    const viewport = sectionNav.getBoundingClientRect();
    const box = link.getBoundingClientRect();
    return box.left < viewport.left - 1 || box.right > viewport.right + 1;
  };
  const reflectClipping = () => {
    sectionNav.toggleAttribute('data-current-clipped', Boolean(current && isClipped(current)));
  };
  const reveal = (link) => {
    if (link && sectionNav.scrollWidth > sectionNav.clientWidth && isClipped(link)) {
      // Scroll the link row only. Focus and the page's vertical position stay where they are.
      sectionNav.scrollLeft = link.offsetLeft - (sectionNav.clientWidth - link.offsetWidth) / 2;
    }
    reflectClipping();
  };
  const place = (link = current) => {
    if (!link) return;
    bead.style.setProperty('--bead-x', link.offsetLeft + 'px');
    bead.style.setProperty('--bead-w', link.offsetWidth + 'px');
  };
  let measuredWidth;
  const layout = () => {
    measuredWidth = sectionNav.clientWidth;
    place();
    const focused = document.activeElement;
    reveal(links.includes(focused) ? focused : current);
  };
  sectionNav.addEventListener('focusin', ({target}) => {
    if (links.includes(target)) reveal(target);
  });
  // Keep manual swipes free. If the current link crosses the edge, use an underline
  // until it comes fully into view so the filled pill never stops halfway.
  sectionNav.addEventListener('scroll', reflectClipping, {passive: true});
  const mark = (link) => {
    if (link === current) return;
    const appearing = !current;
    current?.removeAttribute('aria-current');
    current = link;
    if (appearing) bead.style.transition = 'none';
    place();
    if (appearing) { void bead.offsetWidth; bead.style.transition = ''; }
    current?.setAttribute('aria-current', 'location');
    reveal(current);
    sectionNav.dataset.bead = current ? 'on' : 'off';
  };
  layout();
  sectionNav.dataset.bead = current ? 'on' : 'off';
  if ('ResizeObserver' in window) {
    // Its initial notification can run after a swipe. Only a real resize should recenter the row.
    new ResizeObserver(() => {
      if (sectionNav.clientWidth !== measuredWidth) layout();
    }).observe(sectionNav);
  } else window.addEventListener('resize', layout);
  document.fonts?.ready.then(layout);
  const sections = links.filter(link => link.hash && link.pathname === location.pathname)
    .map(link => ({link, section: document.querySelector(link.hash)})).filter(item => item.section);
  if (sections.length) {
    // The current section persists through its lower whitespace until the next
    // heading crosses the reading line. This keeps one bead sliding between
    // tabs instead of switching it off whenever the line falls into a gap.
    let asked = 0, readingLine = 0, lastScroll = Infinity, stops = [];
    const settle = () => {
      asked = 0;
      const y = scrollY;
      let next;
      for (const {link, top} of stops) {
        if (top <= y + readingLine) next = link;
        else break;
      }
      if (lastScroll - y <= 2 && y > 0) next = sections.at(-1).link;
      mark(next);
    };
    const schedule = () => { if (!asked) asked = requestAnimationFrame(settle); };
    // Measure only after a layout change. Scrolling itself reads scrollY and
    // updates the pill only when the selected section actually changes.
    const measure = () => {
      const inset = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 80;
      readingLine = Math.min(innerHeight * .65, inset + 10);
      lastScroll = document.documentElement.scrollHeight - innerHeight;
      stops = sections.map(({link, section}) => ({link, top: section.getBoundingClientRect().top + scrollY}));
      schedule();
    };
    window.addEventListener('scroll', schedule, {passive:true});
    window.addEventListener('resize', measure, {passive:true});
    window.addEventListener('pageshow', measure);
    document.fonts?.ready.then(measure);
    if (typeof ResizeObserver === 'function') {
      const size = new ResizeObserver(measure);
      size.observe(document.body);
      for (const {section} of sections) size.observe(section);
    }
    measure();
  }
}
