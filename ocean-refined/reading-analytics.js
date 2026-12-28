import {PROJECTS} from './journey-schema.js';
const NAV_SECTIONS=['about','projects','experience','contact','resume'];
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

  const reportTiming = () => {
    const entry = performance.getEntriesByType('navigation')[0];
    if (entry?.domInteractive) track('reading_performance', {ready_ms: Math.round(entry.domInteractive)});
  };
  if (document.readyState === 'complete') reportTiming();
  else addEventListener('load', reportTiming, {once: true});

  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[href]');
    if (!link) return;
    const href = link.getAttribute('href');
    const url = new URL(link.href, location.href);
    const sameSite=url.origin===location.origin;
    const project=sameSite?url.pathname.match(/^\/projects\/([a-z0-9-]+)\/(?:index\.html)?$/)?.[1]:undefined;
    const target_project=PROJECTS.includes(project)?project:undefined;
    const home=sameSite&&['/','/index.html','/profile.html'].includes(url.pathname);
    const target_section=home&&NAV_SECTIONS.includes(url.hash.slice(1))?url.hash.slice(1):undefined;
    const section = link.closest('[data-reading-section]')?.dataset.readingSection;
    // A marked project CTA may stay within this portfolio (Writing or the reef).
    // Only cross-origin HTTP(S) links count as outbound project clicks.
    const action = !sameSite && ['https:', 'http:'].includes(url.protocol) && link.hasAttribute('data-project-link') ? 'project_link'
      : url.protocol === 'mailto:' ? 'email'
      : /^(www\.)?linkedin\.com$/.test(url.hostname) ? 'linkedin'
      : /\.pdf$/i.test(url.pathname) ? (link.hasAttribute('download') ? 'resume_download' : 'resume_open')
      : target_project ? 'open_project'
      : url.origin === location.origin && /^\/blog\/(?:index\.html)?$/.test(url.pathname) ? 'open_writing'
      : url.origin === location.origin && /^\/blog\/(?!narration-credits\/)[a-z0-9-]+\/(?:index\.html)?$/.test(url.pathname) ? 'open_article'
      : target_section ? 'section_jump'
      : url.origin === location.origin && /^\/bookshelf\/(?:index\.html)?$/.test(url.pathname) ? 'open_bookshelf'
      : url.origin===location.origin && url.pathname==='/ocean.html' ? 'open_ocean'
      : home && !url.hash ? 'open_home'
      : href.startsWith('#') ? 'section_jump'
      : link.classList.contains('dv-pill') ? 'portfolio_link' : undefined;
    if (action) track('reading_cta_clicked', {...context, action, section, target_project, target_section});
  });
}
