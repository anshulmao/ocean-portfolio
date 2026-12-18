import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../design/daybreak-study/', import.meta.url));
const root = '/design-lab/daybreak-study/';
const resume = '/assets/portfolio/portfolio-resume.pdf';
const link = {
  mail: 'mailto:anshulramprasad@gmail.com',
  linked: 'https://www.linkedin.com/in/anshulramprasad/',
  git: 'https://github.com/anshulmao',
};
const esc = (x) => String(x).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const assetURL = (s) => esc(s.replace(/^\.\//, '/'));
const ico = (str) => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${str}</svg>`;
const arrow = ico('<path d="M3 12h17m-7-7 7 7-7 7"/>');
const diagonal = ico('<path d="M5 19 19 5M8 5h11v11"/>');
const sun = ico('<path d="M2 16h20M5 20h14m-12-4a5 5 0 1 1 10 0m-5-9V4m-6 6-2-2m14 2 2-2"/>');
const wave = ico('<path d="M2 9c2.5 0 2.5 3 5 3s2.5-3 5-3 2.5 3 5 3 2.5-3 5-3M2 15c2.5 0 2.5 3 5 3s2.5-3 5-3 2.5 3 5 3 2.5-3 5-3"/>');
const choices = [
  { id: 'stillwater', title: 'Stillwater', label: '01 / Dawn', lede: 'The original Daybreak mood, with visual case studies and a quieter page after the hero.' },
  { id: 'shoreline', title: 'Shoreline', label: '02 / Daylight', lede: 'A framed ocean, a compact project index and a closer look at WattMana.' },
  { id: 'blue-hour', title: 'Blue Hour', label: '03 / After dark', lede: 'A dedicated night edition with a featured Rae story, warm type and a dark sea in motion.' },
];
const briefs = {
  rae: ['Sales copilot', 'I lead product for CelcomDigi’s enterprise sales assistant.', '15 → 175', 'monthly active users'],
  reengage: ['Customer-facing AI', 'I owned delivery of the website assistant that qualifies sales leads.', '7% → 18.1%', 'lead rate among engaged visitors'],
  wattmana: ['Home energy', 'How much of a bill can the appliances explain?'],
  sage: ['Voice & health', 'Spoken health notes, organized into a useful timeline.'],
  'ocean-world': ['Interactive portfolio', 'An ocean you can swim through instead of a page you scroll.'],
  openclaw: ['Personal agent', 'What I learned running a personal agent for three weeks.'],
};

export async function renderDaybreakStudy({ out, content, media }) {
  const target = path.join(out, root);
  await fs.mkdir(target, { recursive: true });
  for (const file of ['study.css', 'water.mjs', 'previews']) {
    await fs.cp(path.join(dir, file), path.join(target, file), { recursive: true });
  }
  const projects = content.projects.entries;
  const by = Object.fromEntries(projects.map((p) => [p.id, p]));
  const document = (title, body, cls = '', water = false) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)} · Anshul Ramprasad</title><link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="${root}study.css">${water ? `<script src="${root}water.mjs" type="module"></script>` : ''}</head><body class="${cls}">${body}</body></html>
`;
  const image = (id, sizes, { hero = false } = {}) => {
    const m = media[id];
    if (!m) throw new Error(`Missing Daybreak asset ${id}`);
    const variants = m.responsive?.map((v) => `${assetURL(v.src)} ${v.width}w`).join(', ');
    return `<img src="${assetURL(m.src)}" ${variants ? `srcset="${variants}" sizes="${sizes}"` : ''} alt="${esc(m.alt)}" width="${m.width}" height="${m.height}" decoding="async" ${hero ? 'fetchpriority="high" data-water-image' : 'loading="lazy"'}>`;
  };
  const write = async (route, page) => {
    const folder = path.join(target, route);
    await fs.mkdir(folder, { recursive: true });
    await fs.writeFile(path.join(folder, 'index.html'), page);
  };
  const skip = '<a class="skip" href="#main">Skip to content</a>';
  await write('', document('Daybreak studies', `${skip}<header class="study-nav wrap"><a class="wordmark" href="${root}">${sun} Daybreak studies</a><a href="/design-lab/daybreak/">Original Daybreak ${diagonal}</a></header><main class="wrap lab" id="main" tabindex="-1"><p class="eyebrow">Anshul Ramprasad / Portfolio study</p><h1>Three ways to start the day.</h1><p>One portrait of the work, three visual directions. Open a version to explore the projects and see its ocean move.</p><ol class="choices">${choices.map((v) => `<li><a href="${root}${v.id}/"><img src="${root}previews/${v.id}.webp" width="900" height="563" alt=""><span class="eyebrow">${v.label}</span><h2>${v.title} ${arrow}</h2><p>${v.lede}</p></a></li>`).join('')}</ol><div class="lab-footer"><a href="/design-lab/">${sun} All portfolio concepts</a><span>Review preview · not the live homepage</span></div></main>`, 'lab-page'));

  for (const v of choices) {
    const home = `${root}${v.id}/`;
    const projectHref = (id) => `${home}${id}/`;
    const caseLink = (id, label = 'Read case study') => `<a class="case-link" href="${projectHref(id)}">${esc(label)} ${diagonal}</a>`;
    const header = `${skip}<header class="study-nav wrap"><a class="wordmark" href="${home}">${sun}<span>Anshul Ramprasad</span></a><nav aria-label="Portfolio"><a href="${home}#work">Work</a><a href="${home}#experience">Experience</a><a href="${home}#contact">Contact</a></nav><a class="back-study" href="${root}"><span>Compare</span> ${diagonal}</a></header>`;
    const sea = (night = false) => `<div class="water" data-water>${image(night ? 'surface-night' : 'surface-day', '(max-width: 700px) 100vw, 720px', { hero: true })}<canvas aria-hidden="true" hidden></canvas></div>`;
    const waterControls = `<button type="button" class="water-control" data-water-control hidden aria-pressed="false">${wave}<span>Pause water</span></button>`;
    const hero = {
      stillwater: `<section class="hero hero-still" aria-labelledby="hero-title">${sea()}<div class="hero-veil"></div><div class="wrap hero-copy"><p class="eyebrow">Product manager &amp; AI builder · Kuala Lumpur</p><h1 id="hero-title">Between dives,<br>I build AI products.</h1><a class="under-link" href="#work">Selected work ${arrow}</a></div><div class="wrap hero-bottom"><a href="/ocean.html">View the ocean world ${diagonal}</a>${waterControls}</div></section>`,
      shoreline: `<section class="wrap hero hero-split" aria-labelledby="hero-title"><div class="hero-copy"><p class="eyebrow"><span aria-hidden="true">01</span> Kuala Lumpur, Malaysia</p><h1 id="hero-title">Hi, I’m <br>Anshul.</h1><p>I build AI products for sales teams and experiment with ideas that follow me home.</p><a class="under-link" href="#work">Explore my work ${arrow}</a></div><figure class="surface-figure">${sea()}<figcaption><a href="/ocean.html">From the ocean world ${diagonal}</a>${waterControls}</figcaption></figure></section>`,
      'blue-hour': `<section class="hero hero-night" aria-labelledby="hero-title">${sea(true)}<div class="hero-veil"></div><div class="wrap hero-copy"><p class="eyebrow">Anshul Ramprasad · Kuala Lumpur</p><h1 id="hero-title">The work.<br><em>And the water.</em></h1><p>I lead product for an enterprise AI sales assistant. The ocean is where I go to reset.</p><a class="under-link" href="#work">Selected work ${arrow}</a></div><div class="wrap hero-bottom"><a href="/ocean.html">Enter the ocean world ${diagonal}</a>${waterControls}</div></section>`,
    }[v.id];

    const metric = (id) => `<div class="result"><strong>${briefs[id][2]}</strong><span>${briefs[id][3]}</span></div>`;
    const projectText = (id, { result = false } = {}) => `<div class="project-copy"><p class="eyebrow">${briefs[id][0]}</p><h3><a href="${projectHref(id)}">${esc(by[id].title)}</a></h3><p>${briefs[id][1]}</p>${result ? metric(id) : ''}${caseLink(id)}</div>`;
    const tableau = (id, files) => `<figure class="tableau tableau-${id}"><a class="tableau-inner" href="${projectHref(id)}" aria-label="Open ${esc(by[id].title)} case study">${files.map((f) => image(f, files.length === 1 ? '(max-width: 720px) 88vw, 680px' : '(max-width: 720px) 36vw, 250px')).join('')}</a><figcaption>${id === 'wattmana' ? 'The bill at a glance and where the energy went · sample data' : id === 'rae' ? 'Rae answering questions for account managers' : 'Rae Engage chat and plan selection'}</figcaption></figure>`;
    const smallProjects = () => `<ul class="project-list">${['sage', 'openclaw', 'ocean-world'].map((id) => `<li id="file-${id}"><a href="${projectHref(id)}"><span><strong>${esc(by[id].title)}</strong><span>${briefs[id][1]}</span></span>${diagonal}</a></li>`).join('')}</ul>`;
    const personalVisual = () => `<article id="file-wattmana" class="wattmana">${projectText('wattmana')}${tableau('wattmana', ['wattmana-home', 'wattmana-my-use'])}</article>`;
    const still = `<div class="featured-grid"><article class="project-rae" id="file-rae">${tableau('rae', ['rae-chat'])}${projectText('rae', { result: true })}</article><article class="project-engage" id="file-reengage">${tableau('reengage', ['reengage-welcome', 'reengage-plan'])}${projectText('reengage', { result: true })}</article></div>`;
    const indexed = `<div class="project-index">${['rae', 'reengage'].map((id, i) => `<article id="file-${id}"><span class="ordinal" aria-hidden="true">0${i + 1}</span>${projectText(id)}${metric(id)}</article>`).join('')}</div>`;
    const dark = `<article class="night-lead" id="file-rae">${projectText('rae', { result: true })}${tableau('rae', ['rae-chat'])}</article><article class="night-follow" id="file-reengage">${projectText('reengage')}${metric('reengage')}</article>`;
    const work = `<section class="wrap work" id="work"><div class="section-title"><p class="eyebrow">01 / Selected work</p><h2>At work.</h2><p>Two AI products for CelcomDigi, from internal sales teams to customers on the website.</p></div>${v.id === 'stillwater' ? still : v.id === 'shoreline' ? indexed : dark}<div class="section-title personal-title"><p class="eyebrow">02 / Independent builds</p><h2>After hours.</h2><p>Smaller projects that started with something I wanted to try.</p></div><div class="personal-grid">${personalVisual()}${smallProjects()}</div></section>`;
    const experience = `<section class="wrap experience" id="experience"><div class="section-title"><p class="eyebrow">03 / Experience</p><h2>Experience.</h2><p>From research to leading product at Twimbit.</p><a class="case-link" href="${resume}">Read my résumé ${diagonal}</a></div><div class="timeline">${content.experience.entries.map((p) => `<article><div><h3>${esc(p.title)}</h3><p class="eyebrow">${esc(p.tag)}</p></div><p>${esc(p.summary)}</p></article>`).join('')}</div></section>`;
    const about = `<section class="wrap about" id="about">${image('overview', '(max-width: 600px) 112px, 180px')}<div><h2>A bit about me.</h2><p>I’m Anshul, a product manager in Kuala Lumpur. Outside work I climb, play basketball and dive. I’ve been diving since I was ten, so I built <a href="/ocean.html">a portfolio you can swim through</a>.</p></div></section>`;
    const tools = `<div class="elsewhere"><a href="${link.linked}">LinkedIn ${diagonal}</a><a href="${link.git}">GitHub ${diagonal}</a><a href="${resume}">Résumé ${diagonal}</a></div>`;
    const contact = {
      stillwater: `<footer id="contact" class="contact contact-letter"><div class="wrap"><p class="eyebrow">A note is always welcome</p><h2>Tell me what you’re building.</h2><a class="email-link" href="${link.mail}">Email Anshul ${diagonal}</a>${tools}</div></footer>`,
      shoreline: `<footer id="contact" class="contact contact-index wrap"><div><p class="eyebrow">04 / Contact</p><h2>Start a conversation.</h2></div><div><a class="email-link" href="${link.mail}">anshulramprasad@gmail.com ${diagonal}</a>${tools}</div></footer>`,
      'blue-hour': `<footer id="contact" class="contact contact-night"><div class="wrap"><p class="eyebrow">Back at the surface</p><h2>Write to me.</h2><p>If there’s a project you’d like to talk through, send it my way.</p><a class="email-link" href="${link.mail}">Email Anshul ${diagonal}</a>${tools}</div></footer>`,
    }[v.id];
    await write(v.id, document(`Daybreak / ${v.title}`, `${header}<main id="main" tabindex="-1">${hero}${work}${experience}${about}</main>${contact}`, `${v.id} study-home`, true));

    const titles = {
      role: 'My role', work: 'What I did', outcome: 'What changed',
      why: 'Why this exists', future: 'What’s next', involvement: 'My contribution',
    };
    for (const p of projects) {
      const c = p.caseStudy;
      const gallery = p.gallery || (media[p.id] ? [p.id] : []);
      const figure = (id) => `<figure><a href="${assetURL(media[id].src)}">${image(id, '(max-width: 660px) 88vw, 780px')}</a><figcaption>${esc(media[id].caption || media[id].alt)}</figcaption></figure>`;
      const text = Object.entries(c).filter(([k]) => k !== 'what').map(([k, values]) => `<section><h2>${esc(titles[k] || k)}</h2><div>${[values].flat().map((t) => `<p>${esc(t)}</p>`).join('')}</div></section>`).join('');
      const citations = p.links.map((x) => `<a href="${assetURL(x.url)}">${esc(x.label)} ${diagonal}</a>`).join('');
      const back = `<a class="case-link" href="${home}#file-${p.id}">← Back to selected work</a>`;
      await write(`${v.id}/${p.id}`, document(p.title, `${header}<main class="wrap case" id="main" tabindex="-1">${back}<div class="case-lead"><p class="eyebrow">${esc(p.tag)}</p><h1>${esc(p.title)}</h1><p>${esc(c.what)}</p></div><ul class="case-facts">${p.facts.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>${gallery.length ? `<div class="case-gallery ${p.id}">${gallery.map(figure).join('')}</div>` : ''}${text}<div class="case-sources">${citations}</div>${back}</main>${contact}`, `${v.id} study-case`));
    }
  }
}

