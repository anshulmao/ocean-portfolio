// The one script that runs before a reading page paints. It does two small jobs.
// The night sky: a visitor who chose it keeps it on the next page from the first frame. <body> does not exist yet, so
// the choice is marked on <html> and copied to <body> the moment the parser makes it; daybreak-surface.js owns the
// attribute from then on. On the home page the night still has not loaded yet, so the mark also holds back the dawn one.
// Old addresses: a home alias knows it is a reading link; root links retain the old reef fragments. Route before the
// analytics module executes so aliases and reef handoffs do not emit a second pageview.
(() => {
  const { entryKind, destination } = document.currentScript.dataset;
  try {
    if (sessionStorage.getItem('daybreak:sky') === 'night') {
      const root = document.documentElement;
      root.dataset.daybreakEarly = 'night';
      new MutationObserver((_, watch) => {
        if (!document.body) return;
        watch.disconnect();
        document.body.dataset.daybreakSky ??= 'night';
      }).observe(root, { childList: true });
    }
  } catch { /* Private browsing may block storage: the page stays in daylight. */ }
  if (entryKind === 'page') return;
  let fragment = location.hash;
  try { fragment = decodeURIComponent(fragment); } catch {}
  const reef = /^#(?:(?:finds|log|profile|records|glance|dives|card|work)(?:[/]|$)|(?:about|experience|projects|resume)[/]|(?:tour|highlights|plan|cave|kelp|meadow|terrace|vents|sponges|helmet|wreck|nautilus|anchor|treasure)$)/i;
  const legacyReading = { '#work': '#projects', '#approach': '#about', '#in-short': '#about', '#in-the-work': '#about' };
  let path, hash = location.hash;
  if ((entryKind === 'home' || entryKind === 'reading-alias') && fragment.toLowerCase() === '#bookshelf') {
    path = '/bookshelf/';
    hash = '';
  } else if (entryKind === 'home') {
    if (reef.test(fragment)) path = '/ocean.html';
    else if (location.pathname === '/index.html') path = '/';
  } else {
    path = destination;
    if (entryKind === 'reading-alias') hash = legacyReading[fragment.toLowerCase()] ?? hash;
  }
  if (entryKind === 'home' && !path) {
    window.addEventListener('hashchange', () => {
      if (location.hash.toLowerCase() === '#bookshelf') location.replace('/bookshelf/' + location.search);
    });
  }
  if (path && path.startsWith('/') && !path.startsWith('//')) {
    document.documentElement.setAttribute('data-portfolio-redirecting', '');
    location.replace(path + location.search + hash);
  }
})();
