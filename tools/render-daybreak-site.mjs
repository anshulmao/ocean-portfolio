import {renderBlog} from './render-blog.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {daybreakMission, renderDaybreakHome} from './render-daybreak.mjs';
import {renderBookshelf} from './render-bookshelf.mjs';
import {daybreakHeader, daybreakFooter, daybreakStyles, DAYBREAK_ASSETS, DAYBREAK_SURFACE_SCRIPT, SHARED_STYLES} from './daybreak-chrome.mjs';
import {buildPortfolioFaq} from './build-portfolio-faq.mjs';

const assets = path.join(path.dirname(fileURLToPath(import.meta.url)), '../design/four-directions');
const assetRoute = DAYBREAK_ASSETS;
const title = 'Anshul Ramprasad · Forward deployed AI, product and engineering';
const esc = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const json = (value) => JSON.stringify(value).replaceAll('<', '\\u003c');
const entry = (kind, destination = '/') =>
  `<script src="${assetRoute}portfolio-entry.js" data-entry-kind="${kind}" data-destination="${esc(destination)}"></script>`;

function redirectPage({destination, origin, name, reading = false}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,follow"><link rel="canonical" href="${esc(origin + destination)}"><title>${esc(name)} · Anshul Ramprasad</title><link rel="icon" href="/favicon.svg">${entry(reading ? 'reading-alias' : 'case-alias', destination)}</head><body><main id="main"><h1>${esc(name)}</h1><p>This page moved. <a href="${esc(destination)}">Continue to ${esc(name)}</a>.</p></main></body></html>`;
}

export async function renderDaybreakSite({out, content, media, siteURL}) {
  const origin = new URL(siteURL).origin;
  const target = path.join(out, 'assets/daybreak');
  await fs.mkdir(target, {recursive: true});
  for (const name of ['common.css', 'daybreak.css', 'daybreak-project.css', 'daybreak-controls.css', 'daybreak-media', 'daybreak-surface.js', 'portfolio-entry.js', 'landing-analytics.js']) {
    await fs.cp(path.join(assets, name), path.join(target, name), {recursive: true});
  }
  // Its one relative address is the font, which both halves load from the same place.
  await fs.writeFile(path.join(target, 'portfolio-ui.css'), (await fs.readFile(SHARED_STYLES, 'utf8')).replaceAll('./assets/', '/assets/'));
  await buildPortfolioFaq(path.join(assets, 'faq'), target);
  const overview = content.about.entries.find((v) => v.id === 'overview') ?? content.about.entries[0];
  const person = {'@context': 'https://schema.org', '@type': 'Person', '@id': origin + '/#person', name: 'Anshul Ramprasad',
    url: origin + '/', jobTitle: overview.role ?? overview.tag, sameAs: overview.links.filter((link) =>
      /^https:\/\/(?:www\.)?(?:linkedin\.com|github\.com)\//.test(link.url)).map((link) => link.url)};
  const description = esc(daybreakMission);
  const canonical = esc(origin + '/');
  const social = esc(origin + '/assets/portfolio/daybreak-share.jpg');
  const socialAlt = 'Daybreak portfolio home: Between dives, I build AI products.';
  const image = (id, eager = false, sizes = '(max-width: 760px) 92vw, 50vw') => {
    const asset = media[id], src = (item) => esc(item.src.replace(/^\.\//, '/'));
    return `<img src="${src(asset)}" ${asset.responsive?.length ? `srcset="${asset.responsive.map((rendition) => src(rendition) + ' ' + rendition.width + 'w').join(', ')}" sizes="${sizes}"` : ''} alt="${esc(asset.alt)}" width="${asset.width}" height="${asset.height}" loading="${eager ? 'eager' : 'lazy'}" decoding="async">`;
  };
  const revised = renderDaybreakHome({content, image, escape: esc, assetRoute});
  const home = (alias = false) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${entry(alias ? 'reading-alias' : 'home')}${alias ? '<meta name="robots" content="noindex,follow">' : ''}<title>${title}</title><meta name="description" content="${description}"><link rel="canonical" href="${canonical}"><meta property="og:site_name" content="Anshul Ramprasad"><meta property="og:title" content="${title}"><meta property="og:type" content="website"><meta property="og:description" content="${description}"><meta property="og:url" content="${canonical}"><meta property="og:image" content="${social}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:type" content="image/jpeg"><meta property="og:image:alt" content="${socialAlt}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}"><meta name="twitter:description" content="${description}"><meta name="twitter:image" content="${social}"><meta name="twitter:image:alt" content="${socialAlt}"><link rel="icon" href="/favicon.svg">${daybreakStyles()}<script type="application/ld+json">${json(person)}</script>${alias ? '' : `<script type="module" src="${assetRoute}landing-analytics.js"></script>`}${DAYBREAK_SURFACE_SCRIPT}</head><body class="reading-page daybreak home"><a class="skip" href="#main">Skip to content</a>${daybreakHeader()}<main id="main" tabindex="-1">${revised.main}</main>${revised.contact}</body></html>
`;
  const write = async (file, html) => {
    const target = path.join(out, file);
    await fs.mkdir(path.dirname(target), {recursive: true});
    await fs.writeFile(target, html);
  };
  await write('index.html', home());
  const shelf = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Bookshelf | Anshul Ramprasad</title><meta name="description" content="Anshul Ramprasad's bookshelf."><link rel="canonical" href="${esc(origin + '/bookshelf/')}"><link rel="icon" href="/favicon.svg">${daybreakStyles()}<script type="module" src="${assetRoute}landing-analytics.js"></script>${DAYBREAK_SURFACE_SCRIPT}</head><body class="reading-page daybreak home bookshelf-page" data-daybreak-sky="night"><a class="skip" href="#main">Skip to content</a>${daybreakHeader({page: 'bookshelf', switcher: false})}<main id="main" tabindex="-1">${renderBookshelf(esc)}</main>${daybreakFooter()}</body></html>`;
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
  await fs.copyFile(path.join(assets, 'blog.css'), path.join(out, 'blog.css'));
  const {routes, relatedWriting} = await renderBlog({out, write, origin, esc});
  return {routes: ['/bookshelf/', ...routes], relatedWriting};
}
