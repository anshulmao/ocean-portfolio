// The reading site's markup, drawn from the portfolio sheet in the ocean (ocean-refined/archive.js): the same sections in
// the same order (About, Experience, Projects, Résumé), the same night palette with one light per section, and the same
// pieces (the portrait hero, the career track, the project finds, the case-study blocks, the résumé and its versions).
// The page reads as a dive: it starts at the surface and the water darkens with the scroll, a depth gauge counts down to
// 40 m, and each section rises in as it is reached. The page is markup and CSS (portfolio-dive.css), with a small optional
// depth-gauge fallback for browsers without scroll timelines or visitors who request reduced motion. Links, anchors and
// disclosures work without JavaScript.
import {readingIcon as icon} from './reading-icons.mjs';
import {flush, galleryControls} from './daybreak-chrome.mjs';
import {projectSections} from '../ocean-refined/portfolio-content.js';
import {FEATURED_EVIDENCE} from './editorial-evidence.mjs';
import {PROJECT_BRIEFS} from './project-briefs.mjs';


const BRIEF_ICONS = {'Context': 'users', 'My role': 'briefcase', 'Approach': 'iterate', 'Outcome': 'check', 'Stage': 'compass'};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthIndex = value => { const [year, month] = value.split('-').map(Number); return year * 12 + month - 1; };
const monthLabel = value => { const [year, month] = value.split('-').map(Number); return `${MONTHS[month - 1]} ${year}`; };
const duration = months => {
  const years = Math.floor(months / 12), rest = months % 12;
  return [years && `${years} yr${years > 1 ? 's' : ''}`, rest && `${rest} mo`].filter(Boolean).join(' ') || 'Under 1 mo';
};
const pad = n => String(n).padStart(2, '0');

// Each section is read at a depth and lit by the colour of its site in the ocean (archive.css, section tints).
export const DIVE_SECTIONS = [
  {id: 'projects', label: 'Projects', depth: 8, tint: '#c9a2ff'},
  {id: 'about', label: 'About', depth: 16, tint: '#7ff0cf'},
  {id: 'experience', label: 'Experience', depth: 26, tint: '#ffcf7a'},
  {id: 'resume', label: 'Résumé', depth: 34, tint: '#ff9d8a'},
  {id: 'contact', label: 'Contact', depth: 40, tint: '#8ff4ff'},
];
export const PROJECT_ICONS = {rae: 'build', reengage: 'chat', sage: 'health', wattmana: 'energy', 'ocean-world': 'wave', openclaw: 'code', 'rim-rush': 'basketball'};
const ACCENTS = {rae: 'rae', reengage: 'engage', sage: 'sage', wattmana: 'watt', 'ocean-world': 'world', openclaw: 'claw', 'rim-rush': 'watt'};
export const accentStyle = id => `--accent:var(--o-${ACCENTS[id] ?? 'accent'})`;

// Both reading layouts use the same dates, proportions and accessible role labels.
export function portfolioCareerTrack(roles, escape, now = new Date(), vertical = false) {
  const thisMonth = now.getFullYear() * 12 + now.getMonth();
  const roleEnd = entry => entry.end ? monthIndex(entry.end) : thisMonth;
  const dated = roles.filter(entry => entry.start).sort((a, b) => monthIndex(a.start) - monthIndex(b.start));
  const first = monthIndex(dated[0].start), last = Math.max(...dated.map(roleEnd)), span = Math.max(1, last - first);
  const at = month => `${((month - first) / span * 100).toFixed(2)}%`;
  const ongoing = dated.some(entry => !entry.end), org = dated.every(entry => entry.org === dated[0].org) && dated[0].org;
  const ticks = []; for (let month = Math.ceil((first + 1) / 12) * 12; month < last - 2; month += 12) ticks.push(month);
  const roleIndex = new Map(roles.map((entry, i) => [entry.id, i]));
  const position = vertical ? "bottom" : "left", length = vertical ? "height" : "width";
  const track = `<div class="dv-track" role="group" aria-label="Career track, ${monthLabel(dated[0].start)} to ${ongoing ? 'present' : monthLabel(dated.at(-1).end)}"><div class="dv-track-bar">${dated.map((entry, i) => `<a class="dv-track-seg" href="#${escape(entry.id)}" style="${position}:${at(monthIndex(entry.start))};${length}:${((roleEnd(entry) - monthIndex(entry.start)) / span * 100).toFixed(2)}%;--n:${i};--t:--role-${roleIndex.get(entry.id)}" aria-label="${escape(entry.title)}, ${monthLabel(entry.start)} to ${entry.end ? monthLabel(entry.end) : 'present'}"></a>`).join('')}${vertical ? '<span class="dv-track-dot" aria-hidden="true"><svg viewBox="0 0 60 40" fill="#ffce35" stroke="#122f46" stroke-width="2"><path d="M26 16V5h9v4h-4v7M13 21 3 16v16l10-5z"/><rect x="10" y="12" width="46" height="24" rx="12"/><path d="M14 30q19 6 38-1-3 8-13 7H22q-6 0-8-6" fill="#ef9421" stroke="none"/><circle cx="42" cy="23" r="8" fill="#c4faff"/><circle cx="42" cy="23" r="5" fill="#258dab" stroke="none"/><path d="M39 23q0-3 3-3" stroke="white" fill="none"/><path d="M18 21h9m-9 5h9"/></svg><i></i><i></i><i></i></span>' : ''}</div><div class="dv-track-axis" aria-hidden="true"><span data-edge="start">${monthLabel(dated[0].start)}</span>${ticks.map(month => `<span style="${position}:${at(month)}"${(month - first) / span < .16 || (last - month) / span < .16 ? ' data-tight' : ''}>${month / 12}</span>`).join('')}<span data-edge="end">${ongoing ? 'Present' : monthLabel(dated.at(-1).end)}</span></div></div>`;
  return {track, first, last, dated, ongoing, org, roleEnd};
}

export function diveRenderer({escape, localURL, media, content, now = new Date()}) {
  const projects = content.projects.entries;
  const overview = content.about.entries.find(entry => entry.id === 'overview') ?? content.about.entries[0];
  const approach = content.about.entries.find(entry => entry.id === 'approach');
  const resume = content.resume.entries[0];
  const roles = [...content.experience.entries].sort((a, b) => (b.start ? monthIndex(b.start) : -1) - (a.start ? monthIndex(a.start) : -1));
  const split = entry => { const [kind, ...rest] = entry.tag.split(' · '); return {kind, status: rest.join(' · ') || null}; };

  const external = url => url.startsWith('https:') ? ' target="_blank" rel="noopener noreferrer"' : '';
  const newTab = url => url.startsWith('https:') ? '<span class="sr-only"> (opens a new tab)</span>' : '';
  const linkIcon = link => link.icon ?? (link.download ? 'download' : link.url.startsWith('mailto:') ? 'mail' : /github/.test(link.url) ? 'code' : /linkedin/.test(link.url) ? 'users' : 'diagonal');
  // The sheet's pill: filled for the action the page is for.
  const pill = (link, prefix, primary = false, stripDiagonal = false) => {
    const url = localURL(link.url, prefix); if (!url) return '';
    return `<a class="dv-pill${primary ? ' dv-pill--primary' : ''}" href="${escape(url)}"${link.analyticsProjectLink ? ` data-project-link="${link.analyticsProjectLink}"` : ''}${link.download ? ' download' : ''}${external(url)}>${link.icon === 'dive-flag' ? '<i class="dive-flag" aria-hidden="true"></i>' : ''}<span>${escape(link.label)}</span>${link.icon !== 'dive-flag' && (!stripDiagonal || linkIcon(link) !== 'diagonal') ? icon(linkIcon(link)) : ''}${newTab(url)}</a>`;
  };
  const pills = (links, prefix, label, primaryFirst = false, stripDiagonal = false) => {
    const items = (links ?? []).map((link, i) => pill(link, prefix, primaryFirst && i === 0, stripDiagonal)).filter(Boolean);
    return items.length ? `<div class="dv-pills" role="group" aria-label="${escape(label)}">${items.join('')}</div>` : '';
  };
  const sourceSet = (asset, prefix) => (asset?.responsive ?? []).map(({src, width}) => `${localURL(src, prefix)} ${width}w`).join(', ');
  const picture = (id, prefix, {eager = false, priority = false, sizes = '100vw', dark} = {}) => {
    const asset = media[id]; if (!asset) return '';
    const src = localURL(asset.src, prefix); if (!src) return '';
    const set = sourceSet(asset, prefix), night = dark && media[dark], nightSet = sourceSet(night, prefix);
    const tag = `<img src="${escape(src)}" alt="${escape(asset.alt)}" width="${Number(asset.width)}" height="${Number(asset.height)}" loading="${eager ? 'eager' : 'lazy'}" decoding="async"${priority ? ' fetchpriority="high"' : ''}>`;
    if (!set && !night) return tag;
    const sized = escape(sizes);
    return `<picture>${nightSet ? `<source media="(prefers-color-scheme: dark)" type="image/webp" srcset="${escape(nightSet)}" sizes="${sized}">` : ''}${night ? `<source media="(prefers-color-scheme: dark)" srcset="${escape(localURL(night.src, prefix))}">` : ''}${set ? `<source type="image/webp" srcset="${escape(set)}" sizes="${sized}">` : ''}${tag}</picture>`;
  };
  // A project with no screenshot shows its steps on a field of its own colour.
  const plate = entry => `<span class="dv-plate" role="img" aria-label="${escape(entry.title)}${entry.diagram ? `: ${escape(entry.diagram.steps.join(', then '))}` : ''}">${icon(PROJECT_ICONS[entry.id])}${entry.diagram ? `<span class="dv-plate-steps" aria-hidden="true">${entry.diagram.steps.map((step, i) => `<span><b>${pad(i + 1)}</b>${escape(step)}</span>`).join('')}</span>` : ''}</span>`;
  const thumb = (entry, prefix, sizes = '(max-width: 650px) calc(100vw - 56px), (max-width: 1100px) 44vw, 350px') => picture(entry.id, prefix, {sizes}) || plate(entry);
  const label = (text, mark) => `<p class="dv-label">${mark ? icon(mark) : ''}<span>${text}</span></p>`;

  // --- The frame of every page: the water, the nav, the gauge and the footer ------------------------------------------
  // Fixed layers behind the page: the water column, the caustics near the surface, marine snow and a few bubbles.
  const ocean = `<div class="dv-ocean" aria-hidden="true"><i class="dv-ocean-light"></i><i class="dv-ocean-snow"></i><i class="dv-ocean-deep"></i>${Array.from({length: 9}, (_, i) => `<b class="dv-bubble" style="--i:${i}"></b>`).join('')}</div>`;
  const nav = (prefix, home) => `<header class="dv-nav"><a class="dv-wordmark" href="${home ? '/#top' : '/'}" aria-label="Anshul Ramprasad, portfolio home"><span class="dv-monogram" aria-hidden="true">a.</span><span>Anshul Ramprasad<small>Forward deployed AI</small></span></a><nav class="dv-tabs" aria-label="Portfolio"><ul>${DIVE_SECTIONS.map(section => `<li><a href="${home ? '' : '/'}#${section.id}" style="--tint:${section.tint}">${section.label}</a></li>`).join('')}</ul></nav><a class="dv-pill dv-pill--dive" aria-label="Dive in" href="${prefix}ocean.html">${icon('wave')}<span>Dive in</span></a></header>`;
  // The gauge: the dive computer's depth, read off the scroll. Ticks name the sections at their depths.
  const gauge = `<aside class="dv-gauge" aria-hidden="true"><p class="dv-gauge-read"><span class="dv-gauge-value"></span><small>m</small></p><div class="dv-gauge-rail"><i></i>${[{label: 'Surface', depth: 0, tint: '#e8f3f7'}, ...DIVE_SECTIONS].map(stop => `<span style="--at:${stop.depth / 40};--tint:${stop.tint}">${stop.label}</span>`).join('')}</div></aside>`;

  // --- Home ------------------------------------------------------------------------------------------------------------
  const resumeLink = resume?.links?.find(link => link.download);
  const current = roles.find(entry => entry.start && !entry.end);
  const evidenceLinks = Object.entries(FEATURED_EVIDENCE).map(([id, evidence]) => {
    const entry = projects.find(project => project.id === id);
    if (!entry) return '';
    return `<li><a class="dv-evidence-link" style="${accentStyle(id)}" href="./projects/${entry.id}/index.html"><span class="dv-evidence-name"><b>${escape(entry.title)}</b><small>${escape(evidence.label)}</small></span><span class="dv-evidence-result"><strong>${escape(evidence.metric)}</strong><small>${escape(evidence.hero)}</small></span><span class="dv-evidence-action">${icon('diagonal')}</span></a></li>`;
  }).join('');
  const hero = `<section class="dv-hero" id="top" data-reading-section="top" aria-labelledby="hero-title">
    <div class="dv-hero-copy reading-hero-copy">
      <p class="dv-depth-tag"><i></i>AI product manager · Kuala Lumpur</p>
      <h1 id="hero-title">${escape(overview.title)}</h1>
      <p class="dv-lead"><strong class="dv-greeting">Hi, I’m ${escape(overview.name || 'Anshul')}.</strong> ${escape(overview.summary)}</p>
      <ul class="dv-evidence-links" aria-label="Two projects and their results">${evidenceLinks}</ul>
      <div class="dv-pills"><a class="dv-pill dv-pill--primary" href="#projects">Explore my work ${icon('arrow')}</a>${resumeLink ? `<a class="dv-pill" href="${escape(localURL(resumeLink.url, './'))}" download aria-label="Download résumé">${icon('download')}Résumé</a>` : ''}</div>
    </div>
    <figure class="dv-porthole">
      <div class="dv-porthole-glass">${picture('surface-day', './', {eager:true, priority:true, sizes:'(max-width: 500px) calc(100vw - 40px), (max-width: 900px) 600px, 440px',dark:'surface-night'})}<span class="dv-horizon-line" aria-hidden="true"></span></div>
      <figcaption><div class="dv-dive-notes"><small>INTERACTIVE PORTFOLIO · 00 M</small><strong>Explore beneath the surface</strong><p>Swim at your own pace or follow the guided dive.</p></div><a class="dv-pill dv-dive-entry" href="./ocean.html">${icon('wave')}<span>Enter the ocean</span>${icon('diagonal')}</a></figcaption>
    </figure>
  </section>`;


  const section = (id, body, extra = '') => {
    const info = DIVE_SECTIONS.find(item => item.id === id);
    return `<section id="${id}" data-reading-section="${id}" class="dv-section dv-section--${id}" style="--tint:${info.tint}" aria-labelledby="${id}-title"${extra}><p class="dv-site" aria-hidden="true"><i></i>${pad(info.depth)} m · ${info.label}</p>${body}</section>`;
  };
  const head = (id, title, strap, aside = '') => `<header class="dv-head${aside ? ' dv-head--stat' : ''}"><div><h2 id="${id}-title">${title}</h2>${strap ? `<p class="dv-strap">${strap}</p>` : ''}</div>${aside}</header>`;

  // About: who this is and how to reach them, then the story in three parts with a rail that fills as each is read.
  const contacts = (overview.links ?? []).filter(link => localURL(link.url, './'));
  const rules = (approach?.facts ?? []).map((fact, i) => ({title: fact, text: approach.body[i] ?? ''}));
  const chapters = [
    {id: 'in-short', label: 'In short', body: `<div class="dv-spoken">${overview.body.map(text => `<p>${escape(text)}</p>`).join('')}</div>`},
    approach && {id: 'approach', label: approach.tag || 'How I work', body: `<h3 class="dv-chapter-title">${escape(approach.title)}</h3><p class="dv-chapter-strap">${escape(approach.summary)}</p><ol class="dv-focus" aria-label="Working principles">${rules.map(rule => `<li><strong>${escape(rule.title)}</strong><p>${escape(rule.text)}</p></li>`).join('')}</ol>`},
    approach?.examples?.length && {id: 'in-the-work', label: 'In the work', body: `<h3 class="dv-chapter-title">Examples from my work</h3><ul class="dv-focus" aria-label="In the work">${approach.examples.map(example => { const project = projects.find(entry => entry.id === example.project); return `<li><strong>${escape(example.title)}</strong><p>${escape(example.text)}</p>${project ? `<a class="dv-chip" href="./projects/${project.id}/index.html" style="${accentStyle(project.id)}">${escape(project.title)} ${icon('arrow')}</a>` : ''}</li>`; }).join('')}</ul>`},
  ].filter(Boolean);
  const about = section('about', `<div class="dv-intro"><figure class="dv-portrait">${picture('overview', './', {sizes:'(max-width: 650px) 240px, (max-width: 900px) 200px, 300px'})}</figure><div class="dv-intro-text"><h2 id="about-title">${escape(content.about.title)}</h2><p class="dv-intro-role">${escape(overview.role || overview.title)}</p><ul class="dv-where" aria-label="Where and what"><li>${icon('pin')}<span>${escape(overview.base)}</span></li>${current ? `<li>${icon('briefcase')}<span>${escape(current.title)} at ${escape(current.org)}</span></li>` : ''}<li>${icon('wave')}<span>Certified diver at ten</span></li></ul><div class="dv-pills" role="group" aria-label="Résumé and contact">${resumeLink ? pill({...resumeLink, label: 'Download résumé'}, './', true) : ''}${contacts.map(link => pill(link, './')).join('')}</div></div></div><div class="dv-tale" style="timeline-scope:${chapters.map((_, i) => `--chapter-${i}`).join(',')}"><nav class="dv-rail" aria-label="About me, in three parts"><ol>${chapters.map((item, i) => `<li><a href="#${item.id}" style="--t:--chapter-${i}"><i aria-hidden="true"></i><span>${item.label}</span></a></li>`).join('')}</ol></nav><div class="dv-chapters">${chapters.map((item, i) => `<article class="dv-chapter" id="${item.id}" style="view-timeline-name:--chapter-${i}" aria-labelledby="${item.id}-label"><p class="dv-chapter-label" id="${item.id}-label">${item.label}</p>${item.body}</article>`).join('')}</div></div>`);

  // Experience: the time at the organisation, the career on one track, then each role, newest first.
  const {track, first, last, dated, ongoing, org, roleEnd} = portfolioCareerTrack(roles, escape, now);
  const stat = `<p class="dv-stat"><b>${duration(last - first)}</b><span>across ${dated.length} roles${org ? ` at ${escape(org)}` : ''}${ongoing ? ', and counting' : ''}</span></p>`;
  const roleCard = (entry, i) => {
    const months = entry.start ? roleEnd(entry) - monthIndex(entry.start) : null, live = Boolean(entry.start && !entry.end);
    const stages = (entry.stages ?? []).filter(stage => stage.start && stage.end).sort((a, b) => monthIndex(b.start) - monthIndex(a.start));
    const facts = entry.facts.filter(fact => !(entry.stages ?? []).some(stage => fact.startsWith(stage.label)) && fact !== entry.site);
    return `<li id="${escape(entry.id)}" class="dv-role reading-role${live ? ' dv-role--now' : ''}" style="view-timeline-name:--role-${i}"><div class="dv-role-when"><i class="dv-role-dot" aria-hidden="true"></i>${entry.start ? `<b>${monthLabel(entry.start)} — ${entry.end ? monthLabel(entry.end) : 'Present'}</b><span>${duration(months)}${live ? ' so far' : ''}</span>` : `<b>${escape(entry.tag)}</b>`}</div><div class="dv-role-body"><h3>${escape(entry.title)}</h3><p class="dv-role-org">${escape([entry.org, entry.site].filter(Boolean).join(' · ') || entry.tag)}</p><p class="dv-role-lead">${escape(entry.summary)}</p>${(entry.body ?? []).map(text => `<p>${escape(text)}</p>`).join('')}${stages.length ? `<ul class="dv-stages" aria-label="Titles held">${stages.map(stage => `<li><b>${escape(stage.label)}</b><span>${monthLabel(stage.start)} — ${monthLabel(stage.end)}</span></li>`).join('')}</ul>` : ''}${facts.length ? `<ul class="dv-facts" aria-label="Covered">${facts.map(text => `<li>${icon('check')}<span>${escape(text)}</span></li>`).join('')}</ul>` : ''}</div></li>`;
  };
  const experience = section('experience', `${head('experience', escape(content.experience.title), escape(content.experience.subtitle), stat)}<div class="dv-career" style="timeline-scope:${roles.map((_, i) => `--role-${i}`).join(',')}">${track}<ol class="dv-roles"><i class="dv-roles-fill" aria-hidden="true"></i>${roles.map(roleCard).join('')}</ol></div>`);

  // Projects: every find on one grid, each in its own colour.
  const find = (entry, i) => {
    const {kind, status} = split(entry), featured = Object.hasOwn(FEATURED_EVIDENCE, entry.id);
    return `<li class="dv-find-item${featured ? ' dv-find-item--featured' : ''}" style="--n:${i % 3}"><a class="dv-find reading-project-card" href="./projects/${entry.id}/index.html" style="${accentStyle(entry.id)}"><span class="dv-find-art">${thumb(entry, './', featured ? '(max-width: 650px) calc(100vw - 56px), (max-width: 1100px) 44vw, 525px' : undefined)}</span><span class="dv-find-text"><span class="dv-find-kind">${icon(PROJECT_ICONS[entry.id])}${escape(kind)}</span><strong>${escape(entry.title)}</strong><span class="dv-find-line">${escape(entry.summary)}</span></span><span class="dv-find-foot">${status ? `<span class="dv-chip">${escape(status)}</span>` : ''}<span class="dv-find-open">Read the story ${icon('arrow')}</span></span></a></li>`;
  };
  const work = section('projects', `${head('projects', escape(content.projects.title), escape(content.projects.subtitle))}<ul class="dv-grid" aria-label="Projects">${projects.map(find).join('')}</ul>`);

  // Résumé: the document, and the ways to take it.
  const others = (resume?.alternatives ?? []).filter(link => localURL(link.url, './'));
  const resumeSection = resume ? section('resume', `<div class="dv-resume"><a class="dv-document" href="${escape(localURL(resumeLink.url, './'))}"${external(resumeLink.url)} aria-label="Open the featured résumé PDF">${picture('portfolio-resume', './', {sizes:'(max-width: 650px) 260px, (max-width: 900px) 340px, 380px'})}<span class="dv-document-open">${icon('diagonal')}Open the full résumé</span></a><div class="dv-resume-text">${head('resume', 'Résumé', escape(resume.summary))}<p class="dv-resume-meta">${escape(resume.facts.join(' · '))}</p><div class="dv-prose">${resume.body.map(text => `<p>${escape(text)}</p>`).join('')}</div>${pills(resume.links, './', 'Résumé', true)}${others.length ? `<div class="dv-versions"><p>Other versions</p><ul>${others.map((link, i) => `<li style="--n:${i}"><a href="${escape(localURL(link.url, './'))}" download>${icon('file')}<span>${escape(link.label)}</span>${icon('download')}</a></li>`).join('')}</ul></div>` : ''}</div></div>`) : '';

  const contact = section('contact', `<div class="dv-contact"><h2 id="contact-title">Have a customer problem<br>that needs building?</h2><div><p>I’m looking for forward deployed product and engineering roles in AI. Email is the fastest way to reach me.</p>${pills([...contacts].sort((a, b) => b.url.startsWith('mailto:') - a.url.startsWith('mailto:')), './', 'Contact', true)}<p class="dv-contact-foot"><a class="dv-textlink" href="#top">${icon('arrow')}Back to the surface</a><a class="dv-quietlink" href="./privacy.html">Privacy</a></p></div></div>`);

  const home = hero + work + about + experience + resumeSection + contact;

  // --- A project: what it is, my part, the screens, then the story in blocks ----------------------------------------
  const project = (index, stories = []) => {
    const entry = projects[index], prefix = '../../';
    const [product, contribution] = projectSections(entry);
    const lines = (section, anchor = false) => section.paragraphs.map(({text, outcome}, i) =>
      `<p${anchor && i === 0 ? ' id="story-outcome"' : ''}${outcome ? ' class="case-outcome"' : ''}>${escape(text)}</p>`).join('');
    const rimRush = entry.id === 'rim-rush';
    const screens = [entry.readingCover, entry.id, ...(entry.gallery ?? []), ...(entry.readingGalleryExtras ?? [])].filter((id, i, all) =>
      media[id] && all.findIndex(key => media[key]?.src === media[id].src) === i);
    const captionFor = (id) => media[id].caption || media[id].alt;
    const hasPortraits = screens.some(id => media[id].height > media[id].width);
    const slides = screens.map((id, i) => {
      const asset = media[id], portrait = asset.height > asset.width;
      return `<figure data-screen-slide${portrait ? ' data-screen-portrait' : ''}>
        <a class="screen-view" href="${escape(localURL(asset.src, prefix))}" target="_blank" rel="noopener noreferrer" aria-label="View full size: ${escape(captionFor(id))}">${picture(id, prefix, {eager: !i, sizes: portrait ? '(max-width: 550px) 58vw, 340px' : '(max-width: 960px) 90vw, 920px'})}</a>
        <figcaption><strong>${escape(captionFor(id))}</strong>${asset.description ? `<span>${escape(asset.description)}</span>` : ''}</figcaption></figure>`;
    }).join('');
    const controls = galleryControls(screens.length);
    const lightbox = screens.length ? `<dialog class="screen-lightbox" aria-labelledby="screen-lightbox-caption">
      <div class="screen-lightbox-bar"><a class="screen-original" target="_blank" rel="noopener noreferrer">Open original </a><form method="dialog"><button type="submit" data-screen-close>Close image</button></form></div>
      <div class="screen-lightbox-content"></div><p id="screen-lightbox-caption"></p>
    </dialog>` : '';
    const reef = entry.id === 'ocean-world';
    const links = (reef ? [] : entry.links.filter(link => !rimRush || !link.url.startsWith('https://github.com/')))
      .map((link, i) => ({...link, ...(rimRush && i === 0 ? {label: 'Try Rim Rush', icon: 'basketball'} : {}), analyticsProjectLink: 'links'}));
    if (rimRush) links.push({label: 'Read blog post', url: '/blog/rim-rush/', analyticsProjectLink: 'links'});
    const related = !rimRush && stories.length ? `<div class="case-related-writing">${stories.map(({route, title}) =>
      `<a href="${escape(route)}" aria-label="Read the story: ${title}">${stories.length === 1 ? 'Read the story' : title}</a>`).join('')}</div>` : '';
    if (reef) links.unshift({label: 'Dive in', url: '/ocean.html#finds/ocean-world', icon: 'dive-flag', analyticsProjectLink: 'links'});
    const first = media[screens[0]];
    const adjacent = (direction, item) => {
      const previous = direction === 'Previous';
      const chevron = `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${previous ? 'm15 5-7 7 7 7' : 'm9 5 7 7-7 7'}"/></svg>`;
      return item
        ? `<a class="case-page-arrow" href="/projects/${escape(item.id)}/" rel="${previous ? 'prev' : 'next'}" aria-label="${direction} project: ${escape(item.title)}" title="${direction}: ${escape(item.title)}">${chevron}</a>`
        : `<span class="case-page-arrow" role="link" aria-disabled="true" aria-label="No ${direction.toLowerCase()} project">${chevron}</span>`;
    };
    const brief = Object.hasOwn(PROJECT_BRIEFS, entry.id) ? PROJECT_BRIEFS[entry.id] : null;
    const rows = brief?.overview?.trim()
      ? [
        ['Context', entry.tag, BRIEF_ICONS.Context],
        ['What', brief.overview, PROJECT_ICONS[entry.id]],
        ...(brief.facts ?? []).map(([label, value]) => [label, value, BRIEF_ICONS[label]]),
      ].filter(([label, value]) => label?.trim() && value?.trim())
      : [];
    const briefMarkup = rows.length ? `<section class="case-brief" aria-labelledby="case-brief-title">
      <header class="case-brief-header">
        <h2 id="case-brief-title">TL;DR</h2>
        <a class="case-brief-jump" href="#deep-dive">Read the deep dive ${icon('arrow')}</a>
      </header>
      <table class="case-brief-table">
        <caption class="sr-only">Project at a glance</caption>
        <colgroup><col class="case-brief-label-column"><col></colgroup>
        <tbody>${rows.map(([label, value, glyph], i) => `<tr${label === 'What' ? ' class="case-brief-what"' : ''} style="--brief-row:${i}">
          <th scope="row"><span class="case-brief-key"><span class="case-brief-icon">${icon(glyph)}</span>${escape(label)}</span></th>
          <td><span class="case-brief-value">${escape(value)}</span></td>
        </tr>`).join('')}</tbody>
      </table>
    </section>` : '';
    return `<article class="dv-case bound" style="${accentStyle(entry.id)}">
      <nav class="dv-crumb" aria-label="Project navigation"><a href="/#projects">&larr; All projects</a><div class="case-page-navigation" role="group" aria-label="Adjacent projects">${adjacent("Previous", projects[index-1])}${adjacent("Next", projects[index+1])}</div></nav>
      <header data-reading-section="project-intro"><h1${flush(entry.title)}>${escape(entry.title)}</h1><p>${escape(entry.summary)}</p><section class="dv-project-links" data-reading-section="project-links" aria-label="Project links">${pills(links, prefix, entry.title + ' links', true, true)}</section>${related}</header>
      ${briefMarkup}
      ${slides ? `<section class="case-gallery" data-reading-section="project-screens" aria-labelledby="case-gallery-title" ${hasPortraits ? 'data-portrait-gallery' : `style="--shot:${first.width}/${first.height}"`}>
        <div class="screen-heading sr-only"><h2 id="case-gallery-title">${entry.id === 'ocean-world' ? 'Inside the world' : 'Project images'}</h2></div>
        <div class="screen-strip"${screens.length > 1 ? ' tabindex="0" role="group" aria-label="Image strip"' : ''}>${slides}</div>${controls}${lightbox}</section>` : ''}
      <section class="case-deep-dive" aria-labelledby="deep-dive">
        <h2 id="deep-dive" tabindex="-1">Deep dive</h2>
        <div class="case-notes">
          <section id="story-what"><h3>${escape(product.label)}</h3>${lines(product)}</section>
          <section id="case-evidence"><h3 id="story-role">${escape(contribution.label)}</h3>${lines(contribution, true)}</section>
        </div>
      </section>
      ${entry.id === 'ocean-world' ? '<aside class="case-credits"><a href="/assets/models/CREDITS.md">Model credits</a></aside>' : ''}
    </article>`;
  };

  return {ocean, nav, gauge, home, project};
}
