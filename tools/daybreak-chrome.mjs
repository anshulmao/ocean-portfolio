import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {IDENTITY} from '../ocean-refined/portfolio-content.js';

// The same words as the ocean's masthead, in the order the page scrolls (portfolio-content.js, IDENTITY.nav).
const nav = IDENTITY.nav.reading;
export const DAYBREAK_ASSETS = '/assets/daybreak/';
const attribute = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
// The production assets can be cached for an hour. Couple JS/CSS to the
// new document so a repeat visit cannot keep running a previous release.
const assetName = (name) => {
  const bytes = readFileSync(new URL('../design/four-directions/' + name, import.meta.url));
  return DAYBREAK_ASSETS + name + '?v=' + createHash('sha256').update(bytes).digest('hex').slice(0, 12);
};
// The design tokens the reading site shares with the ocean (ocean-refined/ui-tokens.css) travel inside each document:
// about a kilobyte compressed, no request of their own, and defined before the first stylesheet reads them.
const tokens = readFileSync(new URL('../ocean-refined/ui-tokens.css', import.meta.url), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*\n\s*/g, '').replace(/\s*([{};])\s*/g, '$1').replace(/:\s+/g, ':');
if (/url\(|@font-face|</.test(tokens)) throw Error('ui-tokens.css must hold values only: it is inlined into pages at another path');
const tokenStyle = `<style data-ui-tokens>${tokens}</style>`;
// The one typeface, at the one URL the ocean also reads (ocean-refined/assets/fonts), so it is fetched once for both sites.
const FONT_PRELOAD = '<link rel="preload" as="font" type="font/woff2" crossorigin href="/assets/fonts/manrope.woff2">';
const styleFiles = ['common.css', 'daybreak.css', 'daybreak-project.css', 'daybreak-controls.css'];
const styles = Object.fromEntries(styleFiles.map(name => [name, `<link rel="stylesheet" href="${assetName(name)}">`]));
export const DAYBREAK_SURFACE_SCRIPT = `<script src="${assetName('daybreak-surface.js')}" defer></script>`;
// The one script that runs before the page paints (design/four-directions/portfolio-entry.js): it keeps a visitor's
// night sky from one page to the next, and on the home page and its aliases it routes old addresses. kind 'page' only
// keeps the sky.
export const daybreakEntry = (kind = 'page', destination = '/') =>
  `<script src="${DAYBREAK_ASSETS}portfolio-entry.js" data-entry-kind="${kind}" data-destination="${attribute(destination)}"></script>`;
// The next page a visitor is likely to open is a few kilobytes of HTML that reuses this page's styles, script and font.
// Fetch it when they hover or press, never render it ahead: a page rendered ahead would count a visit nobody made.
export const DAYBREAK_PREFETCH = `<script type="speculationrules">${JSON.stringify({prefetch: [{
  where: {or: [{href_matches: '/projects/*'}, {href_matches: '/bookshelf/'}, {href_matches: '/'}]}, eagerness: 'moderate',
}]})}</script>`;

export function daybreakHeader({page = 'home', switcher = true} = {}) {
  const fromHome = page === 'home';
  const links = nav.map(([id, label]) => `<a href="${fromHome ? '' : '/'}#${id}"${page === 'project' && id === 'projects' ? ' aria-current="location"' : ''}>${label}</a>`).join('');
  const shelf = `<a id="bookshelf-link" href="/bookshelf/"${page === 'bookshelf' ? ' aria-current="page"' : ''}>${IDENTITY.nav.bookshelf}</a>`;
  const control = switcher ? `<button class="daybreak-switch" type="button" role="switch" aria-checked="false" aria-label="${attribute(IDENTITY.actions.nightSky)}" data-daybreak-switch hidden><span class="daybreak-switch-day">Day</span><span class="daybreak-switch-night">Night</span></button>` : '';
  return `<header class="top"><a class="brand" href="/">${IDENTITY.name}</a><nav aria-label="Portfolio">${links}${shelf}</nav>${switcher ? `<div class="review">${control}</div>` : ''}</header>`;
}

export function daybreakFooter({contactLinks = []} = {}) {
  return `<footer class="bound daybreak-subpage-footer">
    <a href="/">Back to portfolio</a>
    ${contactLinks.length ? `<a href="mailto:anshulramprasad@gmail.com">Email</a>${contactLinks.map(url => `<a href="${url.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}" target="_blank" rel="noopener noreferrer">${url.includes('linkedin.com') ? 'LinkedIn' : 'GitHub'}<span class="sr-only"> (opens in a new tab)</span></a>`).join('')}<a href="/assets/models/CREDITS.md">Model credits</a>` : ''}
    <a href="/privacy.html">Privacy</a><span data-daybreak-feedback-slot></span>
  </footer>`;
}

export function daybreakStyles({project = false} = {}) {
  return FONT_PRELOAD + tokenStyle + styles['common.css'] + styles['daybreak.css'] + (project ? styles['daybreak-project.css'] : '') + styles['daybreak-controls.css'];
}

// Utility documents share the reading-site chrome and palette without loading the interactive Ocean.
export function daybreakUtilityPage({title, content, analytics = true}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${daybreakEntry()}<title>${title} · ${IDENTITY.name}</title><link rel="icon" href="/favicon.svg">${daybreakStyles()}${DAYBREAK_PREFETCH}${analytics ? '<script type="module" src="/analytics.js"></script>' : ''}${DAYBREAK_SURFACE_SCRIPT}</head><body class="daybreak home daybreak-subpage daybreak-utility"><a class="skip" href="#main">Skip to content</a>${daybreakHeader({page:'utility'})}<main id="main" class="bound daybreak-utility-content">${content}</main>${daybreakFooter()}</body></html>`;
}
