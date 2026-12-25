// Portfolio coverflow: a native, manually browsed perspective gallery. Shared by
// the Daybreak reading pages and the playable Ocean project archive. Every face
// is an original figure, and its intrinsic aspect ratio determines its size.
// No auto-advance: product screenshots need time to read.
export function mountCoverflow({track, slides, caption, pickers = [], steppers = [], counter, viewSelector}) {
  if (!track || slides.length < 2) return;
  const count = slides.length;
  const views = slides.map(slide => slide.querySelector(viewSelector));
  const pictures = slides.map(slide => slide.querySelector('img'));
  const ratio = pictures.map(img => Number(img?.getAttribute('width')) / Number(img?.getAttribute('height')) || 1.6);
  const portraitCount = ratio.filter(value => value < 1).length;
  track.dataset.coverflowKind = portraitCount === count ? 'portrait' : portraitCount ? 'mixed' : 'wide';
  const quiet = matchMedia('(prefers-reduced-motion: reduce)');
  const wrap = index => ((index % count) + count) % count;
  let at = 0, direction = -1, dragging, suppressClick = false, initialized = false, observer;
  let lastOffsets = [];
  const stageCaption = caption ?? document.createElement('div');
  track.setAttribute('aria-label', (track.getAttribute('aria-label') || 'Project images') + ', use left and right arrow keys to browse');
  // Controls remain available to assistive technology, while the focused
  // carousel itself provides ordinary keyboard navigation without invisible tab stops.
  [...pickers,...steppers].forEach(control => { control.tabIndex = -1; });
  stageCaption.className = 'coverflow-caption';
  stageCaption.setAttribute('aria-live', 'polite');
  if (!caption) track.after(stageCaption);

  function slot(i) {
    let offset = wrap(i - at);
    if (offset > count / 2 || (offset === count / 2 && direction > 0)) offset -= count;
    return offset;
  }

  function layout(animate = false) {
    const width = track.clientWidth;
    if (!width) return;
    const narrow = width < 570;
    const maxWidth = Math.min(width * (narrow ? .89 : .76), 940);
    const cardArea = portraitCount === count
      ? Math.min(540, Math.max(305, width * 1.20))
      : portraitCount ? Math.min(510, Math.max(280, width * .86))
        : Math.min(490, Math.max(165, width * .55));
    const sizes = ratio.map(value => {
      const w = Math.min(maxWidth, cardArea * value);
      return {width:w,height:w/value};
    });
    const center = sizes[at];
    // Reserve the reflection below the card area. The active face is always
    // square-on and unletterboxed; perspective only turns the neighbours.
    const imageHeight = Math.max(...sizes.map(size => size.height));
    track.style.setProperty('--cf-area', imageHeight + 'px');
    track.style.setProperty('--cf-stage', Math.ceil(imageHeight + 30) + 'px');
    slides.forEach((slide, i) => {
      const offset = slot(i), distance = Math.abs(offset), sign = Math.sign(offset), size = sizes[i];
      // Place the projected inner edge outside the front image, leaving a real
      // visual gap even after rotation and perspective foreshortening.
      const depth = -62 - distance * 26, scale = distance > 1 ? .78 : .91;
      const half = size.width * scale / 2, angle = 51 * Math.PI / 180;
      const gap = narrow ? 9 : 24;
      const inner = center.width / 2 + gap + Math.max(0,distance-1)*width*.23;
      const x = sign * (inner * (1050 - depth + half*Math.sin(angle))/1050 + half*Math.cos(angle));
      slide.style.setProperty('--cf-width', size.width.toFixed(2) + 'px');
      slide.style.setProperty('--cf-height', size.height.toFixed(2) + 'px');
      slide.style.setProperty('--cf-x', distance ? x.toFixed(2) + 'px' : '0px');
      slide.style.setProperty('--cf-z', distance ? depth + 'px' : '0px');
      slide.style.setProperty('--cf-angle', (-sign * 51) + 'deg');
      slide.style.setProperty('--cf-scale', distance ? (distance > 1 ? .78 : .91) : 1);
      slide.style.setProperty('--cf-layer', String(count + 3 - distance));
      slide.style.setProperty('--cf-opacity', distance === 0 ? '1' : distance === 1 ? '.83' : distance === 2 ? '.44' : '0');
      const jump = animate && lastOffsets[i] !== undefined && Math.abs(lastOffsets[i] - offset) > 1 && offset !== 0;
      slide.toggleAttribute('data-coverflow-wrap', jump);
      slide.dataset.coverflowOffset = String(offset);
      slide.dataset.coverflowCurrent = String(i === at);
      slide.toggleAttribute('inert', distance > 2);
      slide.setAttribute('aria-hidden', String(i !== at));
      if (views[i]) views[i].tabIndex = i === at ? 0 : -1;
      lastOffsets[i] = offset;
    });
    if (!initialized) {
      initialized = true;
      track.setAttribute('data-coverflow', '');
      track.setAttribute('aria-roledescription','carousel');
      track.parentElement?.setAttribute('data-coverflow-ready','');
    }
  }

  function announce() {
    const figcaption = slides[at].querySelector('figcaption');
    // Clone only text/caption markup; the actual image and its original link
    // stay in precisely one place. No extra image cards at the loop seam.
    stageCaption.replaceChildren(...(figcaption ? [...figcaption.childNodes].map(node => node.cloneNode(true)) : []));
    if (counter) counter.textContent = `${at + 1} / ${count}`;
    pickers.forEach((picker,i) => {
      if (i === at) picker.setAttribute('aria-current','true');
      else picker.removeAttribute('aria-current');
    });
    steppers.forEach(step => step.setAttribute('aria-disabled','false'));
  }

  function go(index, stepDirection) {
    const next = wrap(index);
    if (next === at) return;
    direction = stepDirection || (wrap(next - at) <= count / 2 ? 1 : -1);
    // Keep focus on the keyboard-operated gallery rather than a face that is
    // moving out of the accessible tab order.
    if (views.includes(document.activeElement)) track.focus({preventScroll:true});
    at = next;
    layout(!quiet.matches);
    announce();
  }

  pickers.forEach((picker,i) => picker.addEventListener('click',() => go(i)));
  steppers.forEach((step,i) => step.addEventListener('click',() => {
    const delta = i === 0 ? -1 : 1;
    go(at + delta, delta);
  }));
  const keyMove = event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const delta = event.key === 'ArrowLeft' ? -1 : 1;
    go(event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : at + delta, delta);
  };
  track.addEventListener('keydown',keyMove);
  [...pickers,...steppers].forEach(control => control.addEventListener('keydown',keyMove));
  track.addEventListener('click',event => {
    if (suppressClick) {
      event.preventDefault(); event.stopImmediatePropagation(); suppressClick = false; return;
    }
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const index = slides.findIndex(slide => slide.contains(event.target));
    if (index < 0 || index === at) return; // front face opens the existing lightbox.
    event.preventDefault(); event.stopImmediatePropagation();
    go(index);
  },true);

  // Native pointer gestures: pan-y leaves page scrolling untouched. Horizontal
  // movement is captured only after intent is clear; taps still open/select.
  track.addEventListener('pointerdown',event => {
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
    dragging = {id:event.pointerId,x:event.clientX,y:event.clientY,start:performance.now(),moved:false};
    suppressClick = false;
  });
  track.addEventListener('pointermove',event => {
    if (!dragging || dragging.id !== event.pointerId) return;
    const dx = event.clientX - dragging.x, dy = event.clientY - dragging.y;
    if (!dragging.moved) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { dragging = null; return; }
      if (Math.abs(dx) < 8 || Math.abs(dx) <= Math.abs(dy) * 1.2) return;
      dragging.moved = true;
      track.setPointerCapture?.(event.pointerId);
      track.dataset.coverflowDragging = '';
    }
    if (event.cancelable) event.preventDefault();
    track.style.setProperty('--cf-drag', quiet.matches ? '0px' : Math.max(-100, Math.min(100, dx * .42)) + 'px');
  });
  function finish(event, cancel = false) {
    if (!dragging || dragging.id !== event.pointerId) return;
    const dx = event.clientX - dragging.x, dt = Math.max(1, performance.now() - dragging.start);
    const moved = dragging.moved;
    dragging = null;
    delete track.dataset.coverflowDragging;
    track.style.removeProperty('--cf-drag');
    if (track.hasPointerCapture?.(event.pointerId)) track.releasePointerCapture(event.pointerId);
    if (!moved) return;
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 300);
    if (!cancel && (Math.abs(dx) > Math.min(64, track.clientWidth * .17) || (Math.abs(dx) > 22 && Math.abs(dx) / dt > .42))) {
      const delta = dx < 0 ? 1 : -1;
      go(at + delta, delta);
    }
  }
  track.addEventListener('pointerup',event => finish(event));
  track.addEventListener('pointercancel',event => finish(event,true));
  track.addEventListener('pointerleave',() => { if (dragging && !dragging.moved) dragging = null; });
  // Touch starts with implicit capture on the image/link. Its bubbling lost
  // event is expected when we transfer capture to the track, not a cancellation.
  track.addEventListener('lostpointercapture',event => { if (event.target === track) finish(event,true); });
  track.addEventListener('dragstart',event => event.preventDefault());

  if ('ResizeObserver' in window) {
    observer = new ResizeObserver(() => {
      if (initialized && !track.isConnected) { observer.disconnect(); return; }
      layout();
    });
    observer.observe(track);
  } else {
    const resized = () => {
      if (initialized && !track.isConnected) { window.removeEventListener('resize', resized); return; }
      layout();
    };
    window.addEventListener('resize',resized,{passive:true});
  }
  // The Ocean archive constructs its gallery before inserting the case.
  requestAnimationFrame(() => { layout(); announce(); });
  layout();
  announce();
}
