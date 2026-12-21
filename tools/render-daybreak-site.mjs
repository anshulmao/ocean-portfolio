import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {renderDaybreakHome} from './render-daybreak.mjs';
import {renderBookshelf} from './render-bookshelf.mjs';

const assets = path.join(path.dirname(fileURLToPath(import.meta.url)), '../design/four-directions');
const assetRoute = '/assets/daybreak/';
const title = 'Anshul Ramprasad · Forward deployed AI, product and engineering';
const esc = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const json = (value) => JSON.stringify(value).replaceAll('<', '\\u003c');
const nav = [['projects', 'Projects'], ['experience', 'Experience'], ['about', 'About'], ['contact', 'Contact']];
const navigation = (bookshelfPage = false) => `<nav aria-label="Portfolio">${nav.map(([id, label]) => `<a href="${bookshelfPage ? '/' : ''}#${id}">${label}</a>`).join('')}<a id="bookshelf-link" href="/bookshelf/"${bookshelfPage ? ' aria-current="page"' : ''}>Bookshelf</a></nav>`;

const entry = (kind, destination = '/') =>
  `<script src="${assetRoute}portfolio-entry.js" data-entry-kind="${kind}" data-destination="${esc(destination)}"></script>`;

function redirectPage({destination, origin, name, reading = false}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,follow"><link rel="canonical" href="${esc(origin + destination)}"><title>${esc(name)} · Anshul Ramprasad</title><link rel="icon" href="/favicon.svg">${entry(reading ? 'reading-alias' : 'case-alias', destination)}</head><body><main id="main"><h1>${esc(name)}</h1><p>This page moved. <a href="${esc(destination)}">Continue to ${esc(name)}</a>.</p></main></body></html>`;
}

export async function renderDaybreakSite({out, content, media, siteURL}) {
  const origin = new URL(siteURL).origin;
  const target = path.join(out, 'assets/daybreak');
  await fs.mkdir(target, {recursive: true});
  for (const name of ['common.css', 'daybreak.css', 'fonts', 'daybreak-media', 'daybreak-surface.js', 'portfolio-entry.js', 'landing-analytics.js']) {
    await fs.cp(path.join(assets, name), path.join(target, name), {recursive: true});
  }
  const overview = content.about.entries.find((v) => v.id === 'overview') ?? content.about.entries[0];
  const person = {'@context': 'https://schema.org', '@type': 'Person', '@id': origin + '/#person', name: 'Anshul Ramprasad',
    url: origin + '/', jobTitle: overview.role ?? overview.tag, sameAs: overview.links.filter((link) =>
      /^https:\/\/(?:www\.)?(?:linkedin\.com|github\.com)\//.test(link.url)).map((link) => link.url)};
  const description = esc(overview.summary);
  const canonical = esc(origin + '/');
  const social = esc(origin + '/assets/portfolio/home-page.png');
  const image = (id, eager = false, sizes = '(max-width: 760px) 92vw, 50vw') => {
    const asset = media[id], src = (item) => esc(item.src.replace(/^\.\//, '/'));
    return `<img src="${src(asset)}" ${asset.responsive?.length ? `srcset="${asset.responsive.map((rendition) => src(rendition) + ' ' + rendition.width + 'w').join(', ')}" sizes="${sizes}"` : ''} alt="${esc(asset.alt)}" width="${asset.width}" height="${asset.height}" loading="${eager ? 'eager' : 'lazy'}" decoding="async">`;
  };
  const revised = renderDaybreakHome({content, image, escape: esc, assetRoute});
  const home = (alias = false) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${entry(alias ? 'reading-alias' : 'home')}${alias ? '<meta name="robots" content="noindex,follow">' : ''}<title>${title}</title><meta name="description" content="${description}"><link rel="canonical" href="${canonical}"><meta property="og:site_name" content="Anshul Ramprasad"><meta property="og:title" content="${title}"><meta property="og:type" content="website"><meta property="og:description" content="${description}"><meta property="og:url" content="${canonical}"><meta property="og:image" content="${social}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}"><meta name="twitter:description" content="${description}"><meta name="twitter:image" content="${social}"><link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="${assetRoute}common.css"><link rel="stylesheet" href="${assetRoute}daybreak.css"><script type="application/ld+json">${json(person)}</script>${alias ? '' : `<script type="module" src="${assetRoute}landing-analytics.js"></script>`}<script src="${assetRoute}daybreak-surface.js" defer></script></head><body class="reading-page daybreak home"><a class="skip" href="#main">Skip to content</a><header class="top"><a class="brand" href="/">Anshul Ramprasad</a>${navigation()}<div class="review">${revised.switcher}</div></header><main id="main" tabindex="-1">${revised.main}</main>${revised.contact}</body></html>
`;
  const write = async (file, html) => {
    const target = path.join(out, file);
    await fs.mkdir(path.dirname(target), {recursive: true});
    await fs.writeFile(target, html);
  };
  await write('index.html', home());
  const shelf = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Bookshelf | Anshul Ramprasad</title><meta name="description" content="Anshul Ramprasad's bookshelf."><link rel="canonical" href="${esc(origin + '/bookshelf/')}"><link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="${assetRoute}common.css"><link rel="stylesheet" href="${assetRoute}daybreak.css"><script type="module" src="${assetRoute}landing-analytics.js"></script><script src="${assetRoute}daybreak-surface.js" defer></script></head><body class="reading-page daybreak home bookshelf-page" data-daybreak-sky="night"><a class="skip" href="#main">Skip to content</a><header class="top"><a class="brand" href="/">Anshul Ramprasad</a>${navigation(true)}</header><main id="main" tabindex="-1">${renderBookshelf(esc)}</main><footer class="bound bookshelf-footer"><a href="/">Back to portfolio</a><a href="/privacy.html">Privacy</a><button type="button" data-analytics-toggle hidden>Analytics on</button><span data-daybreak-feedback-slot></span></footer></body></html>`;
  await write('bookshelf/index.html', shelf);
  // These two published reading addresses must still work without JavaScript, including old anchors.
  await write('profile.html', home(true));
  await write('design-lab/daybreak/index.html', home(true));
  for (const project of content.projects.entries) {
    await write(`design-lab/daybreak/${project.id}/index.html`, redirectPage({
      origin, destination: `/projects/${project.id}/`, name: project.title,
    }));
  }
  // Retire old experimental indexes, not the bookmarks to the portfolio they led to.
  for (const file of ['directions.html', ...Array.from({length: 5}, (_, i) => `direction-0${i + 1}.html`), 'design-lab/index.html']) {
    await write(file, redirectPage({origin, destination: '/', name: 'Portfolio', reading: true}));
  }
  return ['/bookshelf/'];
}
