// Measure the deepest content reached using a line 75% down the viewport.
export function captureReadingInteractions(track, enabled, project_id) {
  const sections = [...document.querySelectorAll('[data-reading-section]')];
  const reached = new Map();
  const context = {project_id};
  const milestones = [25, 50, 75, 100];
  let pageDepth = 0;
  let frame = 0;

  function measure() {
    frame = 0;
    if (!enabled()) return;
    const height = document.documentElement.scrollHeight;
    const bottom = scrollY + innerHeight;
    const percentage = height ? 100 * bottom / height : 0;
    for (const progress of milestones) {
      if (progress > pageDepth && (progress === 100 ? bottom >= height - 2 : percentage >= progress)) {
        track('reading_scroll_depth', {...context, progress});
        pageDepth = progress;
      }
    }
    for (const element of sections) {
      const rect = element.getBoundingClientRect();
      if (!rect.height || rect.top >= innerHeight * 0.75) continue;
      const seen = bottom >= height - 2 && rect.bottom <= innerHeight ? 100
        : 100 * (innerHeight * 0.75 - rect.top) / rect.height;
      const section = element.dataset.readingSection;
      for (const progress of [0, ...milestones]) {
        if (progress > (reached.get(element) ?? -1) && seen >= progress) {
          track('reading_section_reached', {...context, section, progress});
          reached.set(element, progress);
        }
      }
    }
  }

  // Start at the actual entry position. An anchor jump is measured as reach, not reading time.
  function schedule() {
    if (!frame) frame = requestAnimationFrame(measure);
  }
  addEventListener('scroll', schedule, {passive: true});
  addEventListener('resize', schedule);
  schedule();

  // How the page loaded for this visitor, sent once when they leave it or put it in the background, which is when the
  // largest paint and the layout shifts are final. lcp_el says whether that paint was the hero image or text. Coarse
  // numbers only; the browsers that do not report a measure leave it out.
  const vitals = {lcp_ms: undefined, lcp_el: undefined, cls: 0, inp_ms: undefined};
  const observe = (type, read, options = {}) => {
    try { new PerformanceObserver(list => list.getEntries().forEach(read)).observe({type, buffered: true, ...options}); }
    catch { /* This browser does not report the measure. */ }
  };
  observe('largest-contentful-paint', entry => {
    vitals.lcp_ms = Math.round(entry.startTime);
    vitals.lcp_el = entry.element?.tagName === 'IMG' || entry.url ? 'img' : 'text';
  });
  observe('layout-shift', entry => { if (!entry.hadRecentInput) vitals.cls += entry.value; });
  // The slowest response to a tap, click or key press stands in for INP on a page with this few interactions.
  observe('event', entry => { if (entry.interactionId) vitals.inp_ms = Math.max(vitals.inp_ms ?? 0, Math.round(entry.duration)); }, {durationThreshold: 40});
  let reported = false;
  const reportTiming = () => {
    if (reported || !enabled()) return;
    const entry = performance.getEntriesByType('navigation')[0];
    if (!entry?.domInteractive) return;
    reported = true;
    track('reading_performance', {ready_ms: Math.round(entry.domInteractive), ...vitals, cls: Math.round(vitals.cls * 1000) / 1000});
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') reportTiming(); });
  addEventListener('pagehide', reportTiming);

  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[href]');
    if (!link) return;
    const href = link.getAttribute('href');
    const url = new URL(link.href, location.href);
    const target_project = url.origin === location.origin
      ? url.pathname.match(/\/projects\/([a-z0-9-]+)\//)?.[1] : undefined;
    const section = link.closest('[data-reading-section]')?.dataset.readingSection;
    const action = link.hasAttribute('data-project-link') ? 'project_link'
      : url.protocol === 'mailto:' ? 'email'
      : /^(www\.)?linkedin\.com$/.test(url.hostname) ? 'linkedin'
      : /\.pdf$/i.test(url.pathname) ? (link.hasAttribute('download') ? 'resume_download' : 'resume_open')
      : target_project ? 'open_project'
      : href.startsWith('#') ? 'section_jump'
      : link.classList.contains('dv-ocean-link') || /\/(?:ocean|index)\.html$/.test(url.pathname) && url.origin === location.origin ? 'open_ocean'
      : link.classList.contains('dv-pill') ? 'portfolio_link' : undefined;
    if (action) track('reading_cta_clicked', {...context, action, section, target_project});
  });
}
