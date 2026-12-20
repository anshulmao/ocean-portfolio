import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {readingIcon as icon} from './reading-icons.mjs';
import {diveRenderer} from './render-dive.mjs';

const templateRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), 'templates');
const escape = (value) => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const json = (value) => JSON.stringify(value).replaceAll('<','\\u003c');

// Keep the established public cases, their evidence anchors and the original analytics annotations.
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
    name: 'Anshul Ramprasad', url: origin + '/', jobTitle: overview.role ?? overview.tag, sameAs: publicLinks};
  const readingSheet = await fs.readFile(path.join(templateRoot, 'portfolio-reading.css'));
  const diveSheet = await fs.readFile(path.join(templateRoot, 'portfolio-dive.css'));
  const diveHash = createHash('sha256').update(diveSheet).digest('hex').slice(0, 12);
  await fs.writeFile(path.join(out, 'portfolio-reading.css'), readingSheet);
  await fs.writeFile(path.join(out, 'portfolio-dive.css'), diveSheet);
  const localURL = (value, prefix) => {
    if (/^https:\/\//.test(value) || /^mailto:/.test(value)) return value;
    if (/^\.\/assets\/[a-zA-Z0-9_./-]+$/.test(value) && !value.includes('..')) return prefix + value.slice(2);
    return null;
  };
  const dive = diveRenderer({escape, localURL, media, content});
  const footer = `<footer class="reading-footer"><p>Anshul Ramprasad <span>·</span> Kuala Lumpur, Malaysia</p><ul><li><a href="mailto:anshulramprasad@gmail.com">Email ${icon('diagonal')}</a></li>${publicLinks.map(url => `<li><a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${/linkedin/.test(url) ? 'LinkedIn' : 'GitHub'} ${icon('diagonal')}<span class="sr-only"> (opens a new tab)</span></a></li>`).join('')}<li><a href="/privacy.html">Privacy</a></li><li><button class="analytics-toggle" type="button" data-analytics-toggle hidden>Analytics on · turn off</button></li><li><a href="/assets/models/CREDITS.md">Model credits</a></li></ul></footer>`;
  const routes = projects.map(entry => `/projects/${entry.id}/`);
  for (let index = 0; index < projects.length; index++) {
    const project = projects[index], canonical = origin + routes[index];
    const title = escape(project.title + ' · Anshul Ramprasad'), description = escape(project.summary);
    const social = escape(origin + '/' + (media[project.id]?.src ?? './assets/portfolio/home-page.png').replace(/^\.\//, ''));
    const creativeWork = {'@context': 'https://schema.org', '@type': 'CreativeWork', name: project.title,
      description: project.summary, url: canonical, creator: {'@id': person['@id'], '@type': 'Person', name: person.name}};
    const html = `<!doctype html>
<html lang="en" data-theme="night"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><meta name="theme-color" content="#0b1630"><title>${title}</title><meta name="description" content="${description}"><link rel="canonical" href="${escape(canonical)}"><meta property="og:site_name" content="Anshul Ramprasad"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:type" content="website"><meta property="og:url" content="${escape(canonical)}"><meta property="og:image" content="${social}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}"><meta name="twitter:description" content="${description}"><meta name="twitter:image" content="${social}"><link rel="icon" href="/favicon.svg"><link rel="preload" href="/assets/fonts/outfit-300.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/assets/fonts/outfit-400.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/tokens.css"><link rel="stylesheet" href="/portfolio-dive.css?v=${diveHash}"><script type="application/ld+json">${json([person, creativeWork])}</script><script type="module" src="/analytics.js"></script></head><body class="reading-page dive-page reading-page--project"><a class="reading-skip" href="#main">Skip to content</a>${dive.ocean}<div class="reading-progress" aria-hidden="true"></div>${dive.nav('../../', false)}<main id="main">${dive.project(index)}</main>${footer}</body></html>
`;
    const directory = path.join(out, 'projects', project.id);
    await fs.mkdir(directory, {recursive: true});
    await fs.writeFile(path.join(directory, 'index.html'), html);
  }
  return {routes: ['/', ...routes]};
}
