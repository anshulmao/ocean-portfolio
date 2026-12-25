import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {diveRenderer} from './render-dive.mjs';
import {auroraFooter} from './aurora-footer.mjs';
import {daybreakHeader, daybreakFooter, daybreakStyles, daybreakEntry, DAYBREAK_ASSETS, DAYBREAK_PREFETCH, DAYBREAK_SURFACE_SCRIPT} from './daybreak-chrome.mjs';
import {IDENTITY} from '../ocean-refined/portfolio-content.js';

const templateRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), 'templates');
const escape = (value) => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const json = (value) => JSON.stringify(value).replaceAll('<','\\u003c');

// Keep the established public cases, their routes and link analytics.
export async function renderPortfolio({out, content, media = {}, siteURL}) {
  const origin = new URL(siteURL).origin, projects = content.projects.entries;
  const ids = new Set();
  for (const project of projects) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(project.id) || ids.has(project.id)) throw Error('Invalid or duplicate project route: ' + project.id);
    ids.add(project.id);
  }
  const overview = content.about.entries.find(entry => entry.id === 'overview') ?? content.about.entries[0];
  const publicLinks = (overview.links ?? []).filter(link => /^https:\/\/(?:www\.)?(?:linkedin\.com|github\.com)\//.test(link.url)).map(link => link.url);
  const person = {'@context': 'https://schema.org', '@type': 'Person', '@id': origin + '/#person',
    name: IDENTITY.name, url: origin + '/', jobTitle: overview.role ?? overview.tag, sameAs: publicLinks};
  const readingSheet = await fs.readFile(path.join(templateRoot, 'portfolio-reading.css'));
  const diveSheet = await fs.readFile(path.join(templateRoot, 'portfolio-dive.css'));
  await fs.writeFile(path.join(out, 'portfolio-reading.css'), readingSheet);
  await fs.writeFile(path.join(out, 'portfolio-dive.css'), diveSheet);
  const localURL = (value, prefix) => {
    if (value === '/ocean.html#finds/ocean-world') return value;
    if (/^https:\/\//.test(value) || /^mailto:/.test(value)) return value;
    if (/^\.\/assets\/[a-zA-Z0-9_./-]+$/.test(value) && !value.includes('..')) return prefix + value.slice(2);
    return null;
  };
  const dive = diveRenderer({escape, localURL, media, content});
  // Keep the pre-Daybreak reading design as an optional route, without competing for indexing.
  // Reuse the established renderer, styles and current approved project links; the primary / and profile alias remain Daybreak.
  const classicNav = dive.nav('./', true).replace('href="/#top"', 'href="#top"');
  const classicHome = dive.home.replace('<a class="dv-quietlink" href="./privacy.html">Privacy</a>', '<a class="dv-quietlink" href="/">Main portfolio</a> · <a class="dv-quietlink" href="./privacy.html">Privacy</a>');
  await fs.writeFile(path.join(out, 'classic.html'), `<!doctype html>
<html lang="en" data-theme="night"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><meta name="theme-color" content="#0b1630"><meta name="robots" content="noindex,follow"><title>${escape(IDENTITY.titles.classic)}</title><meta name="description" content="${escape(IDENTITY.description)}"><link rel="canonical" href="${escape(origin + '/')}"><link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/tokens.css"><link rel="stylesheet" href="/portfolio-dive.css"><noscript><style>html{scroll-behavior:auto!important}*,*::before,*::after{animation:none!important;transition:none!important}</style></noscript></head><body class="reading-page dive-page reading-page--home"><a class="reading-skip" href="#main">Skip to content</a>${dive.ocean}<div class="reading-progress" aria-hidden="true"></div>${classicNav}${dive.gauge}<script type="module" src="/dive-scroll.js"></script><main id="main">${classicHome}</main>${auroraFooter()}</body></html>
`);
  const footer = daybreakFooter({contactLinks: publicLinks});
  const routes = projects.map(entry => `/projects/${entry.id}/`);
  for (let index = 0; index < projects.length; index++) {
    const project = projects[index], canonical = origin + routes[index];
    const title = escape(project.title + ' · ' + IDENTITY.name), description = escape(project.summary);
    const social = escape(origin + '/' + (media[project.readingCover ?? project.id]?.src ?? './assets/portfolio/home-page.png').replace(/^\.\//, ''));
    const creativeWork = {'@context': 'https://schema.org', '@type': 'CreativeWork', name: project.title,
      description: project.summary, url: canonical, creator: {'@id': person['@id'], '@type': 'Person', name: person.name}};
    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${daybreakEntry()}<meta name="color-scheme" content="light dark"><title>${title}</title><meta name="description" content="${description}"><link rel="canonical" href="${escape(canonical)}"><meta property="og:site_name" content="Anshul Ramprasad"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:type" content="website"><meta property="og:url" content="${escape(canonical)}"><meta property="og:image" content="${social}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}"><meta name="twitter:description" content="${description}"><meta name="twitter:image" content="${social}"><link rel="icon" href="/favicon.svg">${daybreakStyles({project: true})}<script type="application/ld+json">${json([person, creativeWork])}</script><script type="module" src="${DAYBREAK_ASSETS}landing-analytics.js"></script>${DAYBREAK_SURFACE_SCRIPT}${DAYBREAK_PREFETCH}</head><body class="reading-page daybreak home daybreak-subpage daybreak-project reading-page--project"><a class="skip" href="#main">Skip to content</a><div class="reading-progress" aria-hidden="true"></div>${daybreakHeader({page: 'project'})}<main id="main" tabindex="-1">${dive.project(index)}</main>${footer}</body></html>
`;
    const directory = path.join(out, 'projects', project.id);
    await fs.mkdir(directory, {recursive: true});
    await fs.writeFile(path.join(directory, 'index.html'), html);
  }
  return {routes: ['/', ...routes]};
}
