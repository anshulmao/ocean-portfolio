import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

const nav = [['projects', 'Projects'], ['experience', 'Experience'], ['about', 'About'], ['contact', 'Contact']];
export const DAYBREAK_ASSETS = '/assets/daybreak/';
// The production assets can be cached for an hour. Couple JS/CSS to the
// new document so a repeat visit cannot keep running a previous release.
const assetName = (name) => {
  const bytes = readFileSync(new URL('../design/four-directions/' + name, import.meta.url));
  return DAYBREAK_ASSETS + name + '?v=' + createHash('sha256').update(bytes).digest('hex').slice(0, 12);
};
const styleFiles = ['common.css', 'daybreak.css', 'daybreak-project.css', 'daybreak-controls.css'];
const styles = Object.fromEntries(styleFiles.map(name => [name, `<link rel="stylesheet" href="${assetName(name)}">`]));
const coverflowStyle = '<link rel="stylesheet" href="/coverflow.css?v=' + createHash('sha256').update(readFileSync(new URL('../ocean-refined/coverflow.css', import.meta.url))).digest('hex').slice(0, 12) + '">';
export const DAYBREAK_SURFACE_SCRIPT = `<script src="${assetName('daybreak-surface.js')}" defer></script>`;

export function daybreakHeader({page = 'home', switcher = true} = {}) {
  const fromHome = page === 'home';
  const links = nav.map(([id, label]) => `<a href="${fromHome ? '' : '/'}#${id}"${page === 'project' && id === 'projects' ? ' aria-current="location"' : ''}>${label}</a>`).join('');
  const shelf = `<a id="bookshelf-link" href="/bookshelf/"${page === 'bookshelf' ? ' aria-current="page"' : ''}>Bookshelf</a>`;
  const control = switcher ? '<button class="daybreak-switch" type="button" role="switch" aria-checked="false" aria-label="Night sky" data-daybreak-switch hidden><span class="daybreak-switch-day">Day</span><span class="daybreak-switch-night">Night</span></button>' : '';
  return `<header class="top"><a class="brand" href="/">Anshul Ramprasad</a><nav aria-label="Portfolio">${links}${shelf}</nav>${switcher ? `<div class="review">${control}</div>` : ''}</header>`;
}

export function daybreakFooter({contactLinks = []} = {}) {
  return `<footer class="bound daybreak-subpage-footer">
    <a href="/">Back to portfolio</a>
    ${contactLinks.length ? `<a href="mailto:anshulramprasad@gmail.com">Email</a>${contactLinks.map(url => `<a href="${url.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}" target="_blank" rel="noopener noreferrer">${url.includes('linkedin.com') ? 'LinkedIn' : 'GitHub'}<span class="sr-only"> (opens in a new tab)</span></a>`).join('')}<a href="/assets/models/CREDITS.md">Model credits</a>` : ''}
    <a href="/privacy.html">Privacy</a><span data-daybreak-feedback-slot></span>
  </footer>`;
}

export function daybreakStyles({project = false} = {}) {
  return styles['common.css'] + styles['daybreak.css'] + (project ? styles['daybreak-project.css'] + coverflowStyle : '') + styles['daybreak-controls.css'];
}

// Utility documents share the reading-site chrome and palette without loading the interactive Ocean.
export function daybreakUtilityPage({title, content, analytics = true}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} | Anshul Ramprasad</title><link rel="icon" href="/favicon.svg">${daybreakStyles()}${analytics ? '<script type="module" src="/analytics.js"></script>' : ''}${DAYBREAK_SURFACE_SCRIPT}</head><body class="daybreak home daybreak-subpage daybreak-utility"><a class="skip" href="#main">Skip to content</a>${daybreakHeader({page:'utility'})}<main id="main" class="bound daybreak-utility-content">${content}</main>${daybreakFooter()}</body></html>`;
}
