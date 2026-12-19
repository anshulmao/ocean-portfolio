import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderDaybreakHome } from './render-daybreak.mjs';

const root = fileURLToPath(new URL('../design/four-directions/', import.meta.url));
const esc = (v) =>
  String(v)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const lab = '/design-lab/';
const resume = '/assets/portfolio/portfolio-resume.pdf';
const mail = 'mailto:anshulramprasad@gmail.com';
const icon = (paths, cls = '') =>
  `<svg class="${cls}" viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${paths}</svg>`;
const home = lab + 'daybreak/';
const iconUser = icon('<circle cx="12" cy="8" r="3"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/>');
const sun = icon('<path d="M2 15h20M5 19h14M6 15a6 6 0 1 1 12 0M12 3v2M4 6l2 2m12 0 2-2"/>');
const up = icon('<path d="M5 19 19 5M6 5h13v13"/>');
const documentPage = (title, body, cls) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)} · Anshul Ramprasad</title><link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="${lab}common.css"><link rel="stylesheet" href="${lab}daybreak.css">${cls === 'home' ? `<script src="${lab}daybreak-surface.js" defer></script>` : ''}</head><body class="daybreak ${cls}">${body}</body></html>`;

const header = (skySwitch = '') => `<a class="skip" href="#main">Skip to content</a><header class="top"><a class="brand" href="${home}">${skySwitch ? '' : sun}Anshul Ramprasad</a><nav aria-label="Portfolio"><a href="${home}#work">Projects</a><a href="${home}#experience">Experience</a><a href="${home}#about">About</a><a href="${home}#contact">Contact</a></nav><div class="review">${skySwitch || `<a href="/profile.html" aria-label="Current portfolio">${iconUser} <span>Current portfolio</span></a>`}</div></header>`;
const caseFooter = `<footer id="contact" class="bound"><h2><a href="${mail}">Get in touch ${up}</a></h2><div><a href="${resume}">Résumé ${up}</a><a href="https://www.linkedin.com/in/anshulramprasad/">LinkedIn ${up}</a><a href="https://github.com/anshulmao">GitHub ${up}</a><a href="/ocean.html">Dive in ${up}</a></div></footer>`;

// Stand-alone Daybreak preview. No other design concepts or global navigation are published here.
export async function renderDaybreakPreview({ out, content, media }) {
  const target = path.join(out, 'design-lab');
  const daybreak = path.join(target, 'daybreak');
  await fs.mkdir(daybreak, { recursive: true });
  for (const name of ['common.css', 'daybreak.css', 'fonts', 'daybreak-media', 'daybreak-surface.js']) {
    await fs.cp(path.join(root, name), path.join(target, name), { recursive: true });
  }
  const image = (id, eager = false, sizes = '(max-width: 760px) 92vw, 50vw') => {
    const m = media[id],
      src = (x) => esc(x.src.replace(/^\.\//, '/'));
    return `<img src="${src(m)}" ${m.responsive?.length ? `srcset="${m.responsive.map((x) => src(x) + ' ' + x.width + 'w').join(', ')}" sizes="${sizes}"` : ''} alt="${esc(m.alt)}" width="${m.width}" height="${m.height}" loading="${eager ? 'eager' : 'lazy'}">`;
  };
  const zoom = (id) =>
    `<figure><a href="${media[id].src.replace(/^\.\//, '/')}" aria-label="Open full size — ${esc(media[id].alt)}">${image(id, false, '(max-width: 1000px) 96vw, 960px')}</a><figcaption>${esc(media[id].caption || media[id].alt)} ${up}</figcaption></figure>`;
  const revised = renderDaybreakHome({ content, image, escape: esc, home, lab });
  await fs.writeFile(path.join(daybreak, 'index.html'), documentPage(
    'Daybreak', header(revised.switcher) + `<main id="main" tabindex="-1">${revised.main}</main>` + revised.contact, 'home',
  ));
  for (const p of content.projects.entries) {
    const c = p.caseStudy;
    const titles = {
      role: 'My role',
      work: 'What I did',
      outcome: 'What changed',
      why: 'Why this exists',
      future: 'What’s next',
      involvement: 'My contribution',
    };
    const gallery = p.gallery || (media[p.id] ? [p.id] : []);
    const paragraphs = Object.entries(c)
      .filter(([k]) => k !== 'what')
      .map(
        ([k, v]) =>
          `<section><h2>${titles[k]}</h2><div>${[v]
            .flat()
            .map((t) => `<p>${esc(t)}</p>`)
            .join('')}</div></section>`,
      );
    const exhibit = (ids) =>
      ids.length ? `<div class="gallery ${p.id}">${ids.map(zoom).join('')}</div>` : '';
    const facts = `<ul>${p.facts.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>`;
    const intro = `<h1>${esc(p.title)}</h1><p>${esc(c.what)}</p>`;
    const lead = `<section class="lead">${intro}</section>`;
    const contentBlocks =
      lead + paragraphs.map((para, i) => para + exhibit(gallery.slice(i * 2, i * 2 + 2))).join('') + facts;
    const sources = p.links
      .map((l) => `<a href="${esc(l.url.replace(/^\.\//, '/'))}">${esc(l.label)} ${up}</a>`)
      .join('');
    const back = `<a class="back" href="${home}#file-${p.id}">← Back to selected work</a>`;
    const contents = `<main id="main" tabindex="-1" class="bound">${back}${contentBlocks}<div class="sources">${sources}</div>${back}</main>`;
    await fs.mkdir(path.join(daybreak, p.id), { recursive: true });
    await fs.writeFile(
      path.join(daybreak, p.id, 'index.html'),
      documentPage(p.title, header() + contents + caseFooter, 'case'),
    );
  }
}
