import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

// In the order the home page reads.
const nav = [['about', 'About'], ['projects', 'Projects'], ['experience', 'Experience'], ['contact', 'Contact']];
export const DAYBREAK_ASSETS = '/assets/daybreak/';
// The production assets can be cached for an hour. Couple JS/CSS to the
// new document so a repeat visit cannot keep running a previous release.
// The interface language is shared with the ocean and lives beside its other sheets.
export const SHARED_STYLES = new URL('../ocean-refined/portfolio-ui.css', import.meta.url);
const assetName = (name) => {
  const bytes = readFileSync(name === 'portfolio-ui.css' ? SHARED_STYLES : new URL('../design/four-directions/' + name, import.meta.url));
  return DAYBREAK_ASSETS + name + '?v=' + createHash('sha256').update(bytes).digest('hex').slice(0, 12);
};
const styleFiles = ['portfolio-ui.css', 'common.css', 'daybreak.css', 'daybreak-project.css', 'daybreak-controls.css'];
const styles = Object.fromEntries(styleFiles.map(name => [name, `<link rel="stylesheet" href="${assetName(name)}">`]));
const coverflowStyle = '<link rel="stylesheet" href="/coverflow.css?v=' + createHash('sha256').update(readFileSync(new URL('../ocean-refined/coverflow.css', import.meta.url))).digest('hex').slice(0, 12) + '">';
export const DAYBREAK_SURFACE_SCRIPT = `<script src="${assetName('daybreak-surface.js')}" defer></script>`;

const SKY_SWITCH = '<button class="site-bar-tool daybreak-switch" type="button" role="switch" aria-checked="false" aria-label="Night sky" data-daybreak-switch hidden><svg viewBox="0 0 24 24" aria-hidden="true"><g class="daybreak-switch-day"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></g><path class="daybreak-switch-night" d="M20 15.4A8.7 8.7 0 0 1 8.6 4a8.7 8.7 0 1 0 11.4 11.4Z"/></svg></button>';
const HOME_LINK = '<a class="site-bar-tool site-bar-home" href="/" aria-label="Home"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6"/></svg></a>';

// Static reading pages can paint the saved theme before their content and deferred controls load.
// The home hero waits for the appropriate ocean scene before painting its theme.
export const DAYBREAK_READING_SKY_BOOT = '<script>try{document.body.dataset.daybreakSky=sessionStorage.getItem("daybreak:sky")==="night"?"night":"day"}catch{}</script>';

// The section bar (portfolio-ui.css). A page other than home starts with the way back to it.
export function daybreakHeader({page = 'home', switcher = true} = {}) {
  const fromHome = page === 'home';
  const links = nav.map(([id, label]) => `<a href="${fromHome ? '' : '/'}#${id}"${page === 'project' && id === 'projects' ? ' aria-current="location"' : ''}>${label}</a>`).join('');
  const shelf = `<a class="site-bar-wide" id="bookshelf-link" href="/bookshelf/"${page === 'bookshelf' ? ' aria-current="page"' : ''}>Bookshelf</a>`;
  const current = page === 'blog' ? ' aria-current="page"' : page === 'article' ? ' aria-current="location"' : '';
  const blog = `<a class="site-bar-wide" href="/blog/"${current}>Writing</a>`;
  return `${!fromHome && switcher ? DAYBREAK_READING_SKY_BOOT : ''}<header class="site-bar daybreak-site-bar">${fromHome ? '' : HOME_LINK}<nav aria-label="Portfolio"><i class="site-bar-bead" aria-hidden="true"></i>${links}${blog}${shelf}</nav>${switcher ? SKY_SWITCH : ''}</header>`;
}

// A title that opens with a straight stem starts on the page's left line (.flush in common.css).
export const flush = (title) => /^[BDEFHIKLMNPR]/.test(title) ? ' class="flush"' : '';

// Render only when a set can be browsed. The script reveals these after mounting the track.
export function galleryControls(count) {
  if (count < 2) return '';
  const arrow = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6"/></svg>';
  return `<div class="screen-controls" hidden>
    <button type="button" data-screen-step="-1" aria-label="Previous image">${arrow}</button>
    <output aria-label="Image position">1 / ${count}</output>
    <button type="button" data-screen-step="1" aria-label="Next image">${arrow}</button>
  </div>`;
}

export function daybreakFooter({contactLinks = []} = {}) {
  return `<footer class="bound daybreak-subpage-footer">
    <a href="/">Back to portfolio</a>
    ${contactLinks.length ? `<a href="mailto:anshulramprasad@gmail.com">Email</a>${contactLinks.map(url => `<a href="${url.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}" target="_blank" rel="noopener noreferrer">${url.includes('linkedin.com') ? 'LinkedIn' : 'GitHub'}<span class="sr-only"> (opens in a new tab)</span></a>`).join('')}<a href="/assets/models/CREDITS.md">Model credits</a>` : ''}
    <a href="/bookshelf/">Bookshelf</a><a href="/privacy.html">Privacy</a><span data-daybreak-feedback-slot></span>
  </footer>`;
}

export function daybreakStyles({project = false} = {}) {
  return styles['portfolio-ui.css'] + styles['common.css'] + styles['daybreak.css'] + (project ? styles['daybreak-project.css'] + coverflowStyle : '') + styles['daybreak-controls.css'];
}

// Utility documents share the reading-site chrome and palette without loading the interactive Ocean.
export function daybreakUtilityPage({title, content, analytics = true}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} | Anshul Ramprasad</title><link rel="icon" href="/favicon.svg">${daybreakStyles()}${analytics ? '<script type="module" src="/analytics.js"></script>' : ''}${DAYBREAK_SURFACE_SCRIPT}</head><body class="daybreak home daybreak-subpage daybreak-utility"><a class="skip" href="#main">Skip to content</a>${daybreakHeader({page:'utility'})}<main id="main" class="bound daybreak-utility-content">${content.replace(/<h1>(.)/, (_, letter) => `<h1${flush(letter)}>${letter}`)}</main>${daybreakFooter()}</body></html>`;
}
