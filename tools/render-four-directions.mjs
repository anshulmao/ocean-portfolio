import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
const arrow = icon('<path d="M3 12h17m-7-7 7 7-7 7"/>', 'arrow');
const up = icon('<path d="M5 19 19 5M6 5h13v13"/>');
const menu = icon('<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/>');
const play = icon('<path d="M7 4v16l12-8Z"/>', 'play');
const pause = icon('<path d="M8 5v14M16 5v14"/>', 'pause');
const sun = icon('<path d="M2 15h20M5 19h14M6 15a6 6 0 1 1 12 0M12 3v2M4 6l2 2m12 0 2-2"/>');
const DIRS = [
  [
    'directory',
    'Directory',
    'Browse by project',
    'Focus a project to see a preview, then open its case study.',
  ],
  ['daybreak', 'Daybreak', 'Start at the waterline', 'A wide ocean opening, followed by projects, experience, and the person behind them.'],
  ['pocket', 'Pocket', 'Try an experiment', 'A deck of independent projects and prototypes.'],
  ['pulse', 'Pulse', 'Look at the numbers', 'Three interactive views of product adoption.'],
];
const labels = {
  rae: 'Sales copilot',
  reengage: 'Lead generation',
  sage: 'Voice & health',
  wattmana: 'Home energy',
  'ocean-world': 'Interactive portfolio',
  openclaw: 'Personal agent',
};
const stories = {
  rae: 'How do you get sales teams to come back?',
  reengage: 'Where do potential customers drop out?',
  wattmana: 'Why doesn’t my electricity bill add up?',
  sage: 'What if I could talk through my health history?',
  openclaw: 'What breaks when an agent runs for three weeks?',
  'ocean-world': 'Can a portfolio feel like a dive?',
};
const art = {
  wattmana: `<path fill="#fff7df" d="M84 26 39 100h53l-18 61 78-88H99l26-47Z"/><path d="M32 45 19 34m11 36-16 1m130 50 13 12m-3-36 17 2"/><path d="M75 68v6m13-6v6m-15 9q7 9 15 0"/>`,
  sage: `<rect x="68" y="22" width="54" height="95" rx="27" fill="#fff7df"/><path d="M48 87a47 47 0 0 0 94 0M95 134v22m-21 0h42m-35-96v8m28-8v8M85 79q10 10 20 0M25 64v27M12 72v11m153-19v27m13-19v11"/>`,
  'ocean-world': `<path fill="#fff7df" d="M25 111h140l-20 28H46Z"/><path d="M96 110V20l50 75H96M83 47 41 95h42Z" fill="#fffbdf"/><path d="M14 152q14-12 27 0t27 0 27 0 27 0 27 0 27 0"/><circle cx="38" cy="38" r="16" fill="#ffd13b"/>`,
  openclaw: `<rect x="33" y="47" width="124" height="91" rx="24" fill="#fff7df"/><path d="M95 47V23M63 79v10m64-10v10m-49 19h34M33 80H18v24h15m124-24h15v24h-15M66 138l-8 18m66-18 8 18"/><circle cx="95" cy="20" r="9" fill="#fff7df"/>`,
};
const drawing = (id) =>
  `<svg aria-hidden="true" viewBox="0 0 190 180" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">${art[id]}</svg>`;
const documentPage = (title, body, dir, cls = '') =>
  // The short, first-party surf clip belongs to the original Daybreak homepage alone.
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)} · Anshul Ramprasad</title><link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="${lab}common.css">${dir ? `<link rel="stylesheet" href="${lab}${dir}.css">` : ''}<script src="${lab}lab.js" defer></script>${dir === 'daybreak' && cls === 'home' ? `<script src="${lab}daybreak-surface.js" defer></script>` : ''}</head><body class="${dir || 'chooser'} ${cls}">${body}</body></html>`;

function chooser() {
  return documentPage(
    'Choose a portfolio',
    `<main><header><span>Anshul Ramprasad</span><a href="/profile.html">Current portfolio ${up}</a></header><h1>Four ways to explore my work</h1><div class="choices">${DIRS.map(([d, title, what, desc]) => `<a href="${lab}${d}/" aria-label="Explore ${title}"><img src="${lab}previews/${d}.webp" alt="" width="1440" height="900"><div><h2>${title}</h2><span>${what} ${arrow}</span></div><p>${desc}</p></a>`).join('')}</div></main>`,
  );
}

export async function renderFourDirections({ out, content, media }) {
  const target = path.join(out, 'design-lab');
  await fs.mkdir(target, { recursive: true });
  for (const name of [
    'common.css', 'lab.js', 'fonts', 'previews', 'daybreak-media', 'daybreak-surface.js',
    ...DIRS.map(([d]) => d + '.css'),
  ])
    await fs.cp(path.join(root, name), path.join(target, name), { recursive: true });
  await fs.writeFile(path.join(target, 'index.html'), chooser());
  const projects = content.projects.entries;
  const byId = Object.fromEntries(projects.map((p) => [p.id, p]));
  const image = (id, eager = false, sizes = '(max-width: 760px) 92vw, 50vw') => {
    const m = media[id],
      src = (x) => esc(x.src.replace(/^\.\//, '/'));
    return `<img src="${src(m)}" ${m.responsive?.length ? `srcset="${m.responsive.map((x) => src(x) + ' ' + x.width + 'w').join(', ')}" sizes="${sizes}"` : ''} alt="${esc(m.alt)}" width="${m.width}" height="${m.height}" loading="${eager ? 'eager' : 'lazy'}">`;
  };
  const zoom = (id) =>
    `<figure><a href="${media[id].src.replace(/^\.\//, '/')}" aria-label="Open full size — ${esc(media[id].alt)}">${image(id, false, '(max-width: 1000px) 96vw, 960px')}</a><figcaption>${esc(media[id].caption || media[id].alt)} ${up}</figcaption></figure>`;
  for (const [d, name] of DIRS) {
    const home = lab + d + '/';
    const link = (id, label, cls = 'text-link') =>
      `<a class="${cls}" href="${home}${id}/">${label} ${arrow}</a>`;
    const header = `<a class="skip" href="#main">Skip to content</a><header class="top"><a class="brand" href="${home}">${d === 'daybreak' ? sun : d === 'pulse' ? '<i></i>' : ''}Anshul Ramprasad</a><nav${d === 'daybreak' ? ' aria-label="Portfolio"' : ''}>${d === 'daybreak' ? `<a href="${home}#work">Projects</a><a href="${home}#experience">Experience</a>` : `<a href="${home}#work">Work</a>`}<a href="${home}#about">About</a><a href="${home}#contact">Contact</a></nav><div class="review"><a href="${lab}" aria-label="All designs">${menu} <span>All designs</span></a>${d === 'daybreak' ? '' : `<button data-motion hidden>${pause}${play}</button>`}</div></header>`;
    const contact = `<footer id="contact" class="bound"><h2><a href="${mail}">Get in touch ${up}</a></h2><div><a href="${resume}">Résumé ${up}</a><a href="https://www.linkedin.com/in/anshulramprasad/">LinkedIn ${up}</a><a href="https://github.com/anshulmao">GitHub ${up}</a><a href="/ocean.html">Dive in ${up}</a></div></footer>`;
    const experience = `<section class="experience bound"${d === 'daybreak' ? ' id="experience"' : ''}><h2>Experience</h2><div>${content.experience.entries.map((p) => `<article><h3>${esc(p.title)}</h3><small>${esc(p.tag)}</small><p>${esc(p.summary)}</p></article>`).join('')}</div></section>`;
    const about = `<section class="about bound" id="about"><figure>${image('overview', false, '(max-width: 700px) 50vw, 300px')}</figure><div><h2>About me</h2><p>I’m a product manager at Twimbit in Kuala Lumpur. I sit with sales teams to see where they get stuck, then work with engineers on the prompts, retrieval and testing behind Rae.</p><p>Outside work, I climb, play basketball and dive. I built an <a href="/ocean.html">ocean you can swim through</a> to show you that part of my life.</p><a class="text-link" href="${resume}">Read my résumé ${up}</a></div></section>`;
    const project = (id, body) =>
      `<article class="project project-${id}" id="file-${id}">${body}</article>`;

    function directory() {
      const order = ['reengage', 'rae', 'wattmana', 'sage', 'ocean-world', 'openclaw'];
      const showcase = {
        reengage: ['reengage-welcome', 'reengage-plan'],
        rae: ['rae-proposals'],
        wattmana: ['wattmana-home', 'wattmana-my-use'],
        sage: ['sage'],
        'ocean-world': ['ocean-world'],
        openclaw: [],
      };
      return `<div class="bound index-intro"><h1>Anshul Ramprasad</h1><div><p>AI product manager &amp; builder</p><p>Kuala Lumpur, Malaysia</p><a href="${resume}">Résumé ${up}</a></div></div><section id="work" class="bound index-work"><div><h2>Selected work</h2><div class="rows">${order.map((id) => project(id, `<div class="listing">${link(id, `<strong>${byId[id].title}</strong><span>${labels[id]}</span>`)}<button class="peek" hidden aria-label="Preview ${byId[id].title}" aria-controls="preview-${id}">+</button></div>`)).join('')}</div></div><div class="proof">${order.map((id, i) => `<a href="${home}${id}/" id="preview-${id}" data-preview="${id}" ${i ? 'hidden' : ''}><div class="show show-${id}">${id === 'openclaw' ? drawing(id) : showcase[id].map((x) => image(x, !i)).join('')}</div><p>${esc(byId[id].summary)} ${up}</p></a>`).join('')}</div></section>${about}${experience}`;
    }
    function daybreak() {
      const still = lab + 'daybreak-media/dawn';
      const essay = (id, text, asset) =>
        project(
          id,
          `<div><h3>${esc(byId[id].title)}</h3><p>${text}</p>${link(id, id === 'openclaw' ? 'Read the OpenClaw notes' : 'Read about ' + byId[id].title)}</div>${asset ? zoom(asset) : ''}`,
        );
      return `<section class="shore" aria-labelledby="daybreak-title">
        <img class="shore-image" src="${still}.webp" srcset="${still}-small.webp 900w, ${still}.webp 1440w" sizes="(max-width: 760px) 900px, 100vw" alt="" width="1440" height="900" fetchpriority="high">
        <video class="shore-film" data-daybreak-film="${still}.mp4" muted playsinline preload="none" disablepictureinpicture disableremoteplayback tabindex="-1" aria-hidden="true"></video>
        <div class="shore-copy"><h1 id="daybreak-title">Between dives,<br>I build AI products.</h1><div class="shore-actions"><a class="dive-link" href="/ocean.html">Dive in ${up}</a><a class="work-link" href="#work">Explore projects ${arrow}</a></div></div>
      </section>
      <p class="bound daybreak-intro">I’m Anshul, a product manager in Kuala Lumpur. I work with sales teams to find where they get stuck, then build and test AI tools with them.</p>
      <section id="work" class="bound essays" aria-labelledby="daybreak-projects"><h2 id="daybreak-projects">Projects</h2>
        <p class="essay-label">Client work</p>
        ${essay('rae', 'At Twimbit, I sat with account managers and used their real questions to test Rae in English, Malay and Chinese.', 'rae-chat')}
        ${essay('reengage', 'I followed the path from a visitor’s first message to a completed lead form on CelcomDigi’s website.', 'reengage-plan')}
        <p class="essay-label">Independent projects</p>
        ${essay('wattmana', 'I wanted to see the gap between a meter reading and what my appliances could explain.', 'wattmana-my-use')}
        ${essay('sage', 'I built a voice journal to turn spoken notes into a timeline I could bring to an appointment.', 'sage')}
        ${essay('openclaw', 'I gave a personal agent an inbox for the articles and videos I kept losing. Seven reinstalls later, I had a story to tell.')}
        ${essay('ocean-world', 'I built a portfolio you can swim through, from the surface to the reef.', 'ocean-world')}
      </section>
      ${experience}
      <section id="about" class="bound letter" aria-labelledby="daybreak-about"><div><h2 id="daybreak-about">About</h2><p>I’ve been diving since I was ten. When I wanted to build a portfolio, I started with the place I feel most at home.</p><p>Away from my desk, I climb, play basketball and look for the next chance to get back underwater.</p>${link('ocean-world', 'How I built the ocean')}</div>${image('overview')}</section>`;
    }
    function pocket() {
      const deck = ['wattmana', 'sage', 'ocean-world', 'openclaw'];
      return `<section class="desk bound" id="work"><div class="desk-copy"><h1>Things I build<br>after work<span>.</span></h1><p>By day I lead product for Rae. These are the small experiments I make when a question follows me home.</p><a class="pill" href="#day-job">See my day job ${arrow}</a></div>
   <div class="deck"><div class="pack">${deck.map((id, i) => `<div class="ticket" data-slot="${i}" data-card="${id}" aria-hidden="true"><span>${labels[id]}</span>${drawing(id)}<strong>${byId[id].title}</strong></div>`).join('')}</div><div class="controls" hidden><button data-step="-1" aria-label="Previous experiment">${arrow}</button><a data-card-link href="${home}wattmana/" aria-live="polite">Open WattMana</a><button data-step="1" aria-label="Next experiment">${arrow}</button></div></div></section>
   <section class="day-job bound" id="day-job"><h2>At work</h2>${['rae', 'reengage'].map((id) => project(id, `<div><h3>${byId[id].title}</h3><p>${esc(byId[id].summary)}</p>${link(id, 'See the project')}</div>${zoom(id === 'rae' ? 'rae-proposals' : 'reengage-plan-details')}`)).join('')}</section>
   <section class="shelf bound"><h2>After hours</h2>${deck.map((id) => project(id, link(id, drawing(id) + `<strong>${byId[id].title}</strong><span>${stories[id]}</span>`))).join('')}</section>${about}${experience}`;
    }
    function pulse() {
      const metrics = [
        [
          'Rae',
          'Monthly active users',
          '15',
          '175',
          'I helped bring sales teams back to Rae through product updates, launches and training.',
          15,
          175,
          'rae',
        ],
        [
          'Rae Engage',
          'Lead rate',
          '7%',
          '18.1%',
          'Share of engaged visitors who became leads, from the first journey to the latest.',
          70,
          181,
          'reengage',
        ],
        [
          'Rae Engage',
          'Form completion',
          '25%',
          '46%',
          'More visitors finished the lead form after we shortened it.',
          25,
          46,
          'reengage',
        ],
      ];
      const dots = (start, end) =>
        Array.from({ length: end }, (_, i) => {
          const a = i * 2.39996323,
            r = Math.sqrt((i + 0.5) / end) * 46;
          return `<circle cx="${(50 + Math.cos(a) * r).toFixed(2)}" cy="${(50 + Math.sin(a) * r).toFixed(2)}" r="${(4.55 / Math.sqrt(end / 40)).toFixed(2)}" style="--i:${i}" fill="${i < start ? 'currentColor' : 'var(--hot)'}"/>`;
        }).join('');
      return `<section class="score bound"><h1>AI product manager · Kuala Lumpur</h1><div class="results" aria-live="polite">${metrics.map(([title, label, start, end, copy, a, b, id], i) => `<article data-metric="${i}" ${i ? 'hidden' : ''}><div><h2>${title} / ${label}</h2><div class="count">${start}${arrow}<strong>${end}</strong></div><p>${copy}</p>${link(id, 'Read the case study')}</div><figure><svg viewBox="0 0 100 100" aria-hidden="true">${dots(a, b)}</svg><figcaption>One dot = ${['one active user', '0.1 percentage point', 'one percentage point'][i]} · White shows the starting value</figcaption></figure></article>`).join('')}</div>
   <div class="selectors" hidden>${['Adoption', 'Lead rate', 'Completion'].map((label, i) => `<button data-index="${i}" aria-pressed="${!i}">${label}</button>`).join('')}</div></section>
   <section id="work" class="bound bill"><h2>All projects</h2>${projects.map((p) => project(p.id, link(p.id, `<strong>${p.title}</strong><span>${esc(p.summary)}</span>`))).join('')}</section>${about}${experience}`;
    }
    const opening = { directory, daybreak, pocket, pulse }[d]();
    await fs.mkdir(path.join(target, d), { recursive: true });
    await fs.writeFile(
      path.join(target, d, 'index.html'),
      documentPage(
        name,
        header + `<main id="main" tabindex="-1">${opening}</main>` + contact,
        d,
        'home',
      ),
    );
    for (const p of projects) {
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
      const contentBlocks = () => {
        switch (d) {
          case 'directory':
            return (
              lead +
              facts +
              exhibit(gallery.slice(0, 1)) +
              paragraphs.join('') +
              exhibit(gallery.slice(1))
            );
          case 'daybreak':
            return (
              lead +
              paragraphs.map((para, i) => para + exhibit(gallery.slice(i * 2, i * 2 + 2))).join('') +
              facts
            );
          case 'pocket':
            return (
              `<section class="lead"><div>${intro}</div>${art[p.id] ? drawing(p.id) : ''}</section>` +
              facts +
              paragraphs[0] +
              exhibit(gallery) +
              paragraphs.slice(1).join('')
            );
          case 'pulse':
            return (
              lead +
              facts +
              (c.outcome ? [paragraphs.at(-1), ...paragraphs.slice(0, -1)] : paragraphs).join('') +
              exhibit(gallery)
            );
        }
      };
      const sources = p.links
        .map((l) => `<a href="${esc(l.url.replace(/^\.\//, '/'))}">${esc(l.label)} ${up}</a>`)
        .join('');
      const back = `<a class="back" href="${home}#file-${p.id}">← Back to selected work</a>`;
      const contents = `<main id="main" tabindex="-1" class="bound">${back}${contentBlocks()}<div class="sources">${sources}</div>${back}</main>`;
      await fs.mkdir(path.join(target, d, p.id), { recursive: true });
      await fs.writeFile(
        path.join(target, d, p.id, 'index.html'),
        documentPage(p.title, header + contents + contact, d, 'case'),
      );
    }
  }
}
