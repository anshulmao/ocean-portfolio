import { auroraFooter } from './aurora-footer.mjs';
import { accentStyle, portfolioCareerTrack, PROJECT_ICONS } from './render-dive.mjs';
import { readingIcon } from './reading-icons.mjs';

// LinkedIn and GitHub silhouettes from Bootstrap Icons (MIT); the words remain visible.
const linkedInIcon = '<svg viewBox="0 0 16 16" fill="currentColor" focusable="false" aria-hidden="true"><path d="M0 1.146C0 .513.526 0 1.175 0h13.65C15.474 0 16 .513 16 1.146v13.708c0 .633-.526 1.146-1.175 1.146H1.175C.526 16 0 15.487 0 14.854zm4.943 12.248V6.169H2.542v7.225zM3.743 5.182c.837 0 1.358-.554 1.358-1.248-.015-.71-.52-1.248-1.342-1.248S2.4 3.225 2.4 3.934c0 .694.521 1.248 1.327 1.248zm4.908 8.212V9.359c0-.216.016-.432.08-.586.173-.431.568-.878 1.232-.878.869 0 1.216.662 1.216 1.634v3.865h2.4V9.25c0-2.22-1.184-3.252-2.764-3.252-1.274 0-1.845.7-2.164 1.192v.025h-.016l.016-.025V6.169h-2.4c.03.678 0 7.225 0 7.225z"/></svg>';
const githubIcon = '<svg viewBox="0 0 16 16" fill="currentColor" focusable="false" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.01.08-2.11 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.91.08 2.11.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8"/></svg>';
const down = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 4v15m-5-5 5 5 5-5"/></svg>';

const books = [
  ['walden', 'Walden', 'Henry David Thoreau', '#5b6248', 38],
  ['meditations', 'Meditations', 'Marcus Aurelius', '#2f3a4a', 34],
  ['art-of-war', 'The Art of War', 'Sun Tzu', '#b5452f', 28],
  ['middlemarch', 'Middlemarch', 'George Eliot', '#e3d7b8', 52],
  ['moby-dick', 'Moby-Dick', 'Herman Melville', '#1f4e79', 48],
  ['frankenstein', 'Frankenstein', 'Mary Shelley', '#3b3b3b', 36],
  ['the-prince', 'The Prince', 'Niccolò Machiavelli', '#d9a93f', 30],
  ['leaves-of-grass', 'Leaves of Grass', 'Walt Whitman', '#3f6b4f', 42],
  ['on-liberty', 'On Liberty', 'John Stuart Mill', '#8a8174', 32],
  ['the-odyssey', 'The Odyssey', 'Homer', '#7a3b2e', 46],
];

export function renderBookshelf(escape) {
  return `<section class="daybreak-bookshelf bound" id="bookshelf" aria-labelledby="bookshelf-title" data-drift="section">
    <header class="daybreak-bookshelf-heading"><h1 id="bookshelf-title">Bookshelf</h1><p>Sample titles</p></header>
    <div class="daybreak-shelf" data-bookshelf role="group" aria-label="Books">
      ${books.map(([id, title, author, color, thickness], index) => `<button type="button" class="daybreak-book" data-book="${escape(id)}" data-title="${escape(title)}" data-author="${escape(author)}" aria-label="${escape(title)}, ${escape(author)}" aria-pressed="${id === 'middlemarch'}" style="--book-color:${color};--book-width:${thickness}px;--book-height:${145 + (index % 4) * 12}px;--book-ink:${['middlemarch','the-prince'].includes(id) ? '#26332e' : '#fff7e4'}"><span>${escape(title)}</span><i aria-hidden="true"></i></button>`).join('')}
    </div>
    <div class="daybreak-bookshelf-caption"><p data-book-caption aria-live="polite"><strong>Middlemarch</strong> · George Eliot</p><label class="daybreak-book-sound"><input type="checkbox" checked data-book-sound> Sound</label></div>
    <p class="daybreak-bookshelf-hint">Click a book to pull it out. Arrow keys browse the shelf.</p>
  </section>`;
}

const faq = [
  ["Where are you based, and are you open to relocation?", "I'm based in Malaysia and open to relocating anywhere. I love exploring new places and getting to know different cultures."],
  ["What are your hobbies?", "I play basketball, draw, vibe code for fun, and love reading and learning. You can see what I've been reading lately on my ", {href: "/bookshelf/", label: "bookshelf"}],
  ["What inspired the ocean-themed portfolio?", "I've been diving since I was ten. The ocean is where I feel most at home, and I wanted to bring that part of my life into my portfolio."],
];

function renderFaq(escape) {
  return `<section class="daybreak-faq bound" id="faq" aria-labelledby="faq-title">
    <h2 id="faq-title">FAQ</h2>
    <div class="daybreak-accordion" data-slot="accordion">
      ${faq.map(([question, answer, link]) => `<details name="daybreak-faq" data-slot="accordion-item">
        <summary data-slot="accordion-trigger">${escape(question)}<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></summary>
        <div data-slot="accordion-content"><p>${escape(answer)}${link ? `<a href="${escape(link.href)}">${escape(link.label)}</a>.` : ''}</p></div>
      </details>`).join('')}
    </div>
  </section>`;
}

export function renderDaybreakHome({ content, image, escape, assetRoute }) {
  const about = content.about.entries.find((e) => e.id === 'overview');
  const roles = [...content.experience.entries].sort((a,b) => (b.start ?? '').localeCompare(a.start ?? ''));
  const resume = content.resume.entries[0].links.find((link) => link.download);
  const experience = portfolioCareerTrack(roles, escape, new Date(), true);
  const known = {rae:'rae',reengage:'reengage',wattmana:'wattmana-my-use',sage:'sage','ocean-world':'ocean-world'};
  const projectOrder = ['rae', 'reengage', 'sage', 'wattmana'];
  const rank = (entry) => projectOrder.includes(entry.id) ? projectOrder.indexOf(entry.id) : 99;
  const previewEvidence = {
    rae: ['Product lead · evaluation and adoption', '350+ registered users · monthly active users 15 → 175'],
    reengage: ['Owned requirements, conversation design and testing', '219 leads during the 18 Aug–30 Oct 2026 pilot'],
    sage: ['Solo product, design and build', 'Lovable Vibeathon finalist · prototype'],
    wattmana: ['Solo product, design and build', 'Web and mobile prototypes · sample-data demo'],
  };
  const cards = [...content.projects.entries].sort((a, b) => rank(a) - rank(b)).map((entry,i) => {
    const featured = i < 2;
    const [kind, status] = entry.tag.split(' · ');
    const art = entry.id === 'wattmana'
      ? image('wattmana-home') + image('wattmana-my-use')
      : known[entry.id]
        ? image(known[entry.id], false, '(max-width: 650px) 86vw, (max-width: 1100px) 46vw, 560px')
        : '<span class="daybreak-code" aria-hidden="true">' + readingIcon('code') + '</span>';
    return `<li id="file-${entry.id}" class="project project-${entry.id} dv-find-item${featured ? ' dv-find-item--featured' : ''}" data-drift="card" style="--order:${i % 3};${accentStyle(entry.id)}">
      <span class="daybreak-legacy-anchor" id="${entry.id}" aria-hidden="true"></span><a class="dv-find text-link" href="/projects/${entry.id}/">
        <span class="dv-find-art">${art}</span>
        <span class="dv-find-text"><span class="dv-find-kind">${readingIcon(PROJECT_ICONS[entry.id])}${escape(kind)}</span><strong>${escape(entry.title)}</strong><span class="dv-find-line">${escape(entry.summary)}</span>${previewEvidence[entry.id] ? `<span class="daybreak-preview-evidence"><span><b>My contribution</b> ${escape(previewEvidence[entry.id][0])}</span><span><b>Result</b> ${escape(previewEvidence[entry.id][1])}</span></span>` : ''}</span>
        <span class="dv-find-foot">${status ? `<span class="dv-chip">${escape(status)}</span>` : ''}<span class="dv-find-open">Read case study</span></span>
      </a></li>`;
  }).join('');
  const film = (preset) => {
    const prefix = assetRoute + 'daybreak-media/' + preset;
    return `<div class="shore-scene" data-scene="${preset}" aria-hidden="true">
      <img class="shore-image" src="${prefix}.webp" srcset="${prefix}-small.webp 900w, ${prefix}.webp 1440w" sizes="(max-width: 760px) 900px, 100vw" alt="" width="1440" height="900"${preset==='dawn'?' fetchpriority="high"':''}>
      <canvas class="shore-motion" data-daybreak-motion width="960" height="600" aria-hidden="true"></canvas>
    </div>`;
  };
  const main = `<div class="daybreak-waterline" data-daybreak-waterline>
    <div class="daybreak-camera" aria-hidden="true">
      <div class="daybreak-camera-air" data-daybreak-air>
        ${film('dawn')}<template data-daybreak-night>${film('night')}</template>
        <div class="daybreak-ambient" data-daybreak-ambient>
          <svg class="daybreak-sighting" viewBox="0 0 1000 625" preserveAspectRatio="xMidYMid slice" focusable="false">
            <defs><path id="daybreak-glider" d="M-15 1q6-2 11-2-4-3-5-7 6 2 11 6 5-1 11 0l4 1q-4 4-14 3-2 3-5 4l-1-4-6 1-5 3 1-4z"/></defs>
            <g data-daybreak-fish><use href="#daybreak-glider"/></g><g data-daybreak-fish><use href="#daybreak-glider"/></g>
            <g data-daybreak-fish><use href="#daybreak-glider"/></g><g data-daybreak-fish><use href="#daybreak-glider"/></g>
          </svg>
        </div>
      </div>
      <div class="daybreak-camera-under">
        <div class="daybreak-camera-shallows"></div><div class="daybreak-camera-depth"></div>
        <div class="daybreak-camera-light"></div>
      </div>
      <svg class="daybreak-camera-waterline" viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false">
        <defs><linearGradient id="daybreak-lens-seam" x2="0" y2="1">
          <stop stop-color="#e9f4d5" stop-opacity="0"/><stop offset=".45" stop-color="#ace0d7" stop-opacity=".7"/><stop offset="1" stop-color="#e0fffa" stop-opacity="0"/>
        </linearGradient></defs>
        <path class="daybreak-lens-band" data-daybreak-band fill="url(#daybreak-lens-seam)"/>
        <path class="daybreak-lens-edge" data-daybreak-edge fill="none"/>
      </svg>
      <div class="daybreak-camera-exit"></div>
    </div>
    <section class="shore" id="top" data-reading-section="top" aria-labelledby="daybreak-title">
      <div class="shore-copy"><p>AI product manager · Kuala Lumpur</p><h1 id="daybreak-title"><span class="daybreak-chromatic"><span class="daybreak-chromatic-layer layer-warm" aria-hidden="true">Between dives,<br>I build AI products.</span><span class="daybreak-chromatic-layer layer-cool" aria-hidden="true">Between dives,<br>I build AI products.</span><span class="daybreak-chromatic-face">Between dives,<br>I build AI products.</span></span></h1>
        <div class="shore-actions"><a class="daybreak-action daybreak-action--solid dive-link" href="/ocean.html"><i class="dive-flag" aria-hidden="true"></i> Dive in ${down}</a><a class="daybreak-action work-link" href="#projects">Explore projects ${down}</a></div>
      </div>
    </section>
  </div>
  <div class="daybreak-descent" aria-hidden="true"><div class="daybreak-descent-sea"></div><i></i></div>
  <div class="bound daybreak-reading">
    <section id="about" data-reading-section="about" class="letter" aria-labelledby="daybreak-about">
      <div data-drift="section"><span class="daybreak-legacy-anchor" id="approach" aria-hidden="true"></span><span class="daybreak-legacy-anchor" id="in-short" aria-hidden="true"></span><span class="daybreak-legacy-anchor" id="in-the-work" aria-hidden="true"></span><h2 id="daybreak-about">About</h2><p>I’m an AI product manager who turns complex problems into useful products.</p><p>I’ve been diving since I was ten. When I wanted to build a portfolio, I started with the place I feel most at home.</p><p>Away from my desk, I climb, play basketball and look for the next chance to get back underwater.</p></div>
      <figure class="daybreak-portrait" data-drift="portrait">${image('overview',false,'(max-width: 760px) 72vw, 420px')}</figure>
    </section>
    <section id="projects" data-reading-section="projects" aria-labelledby="daybreak-projects"><span class="daybreak-legacy-anchor" id="work" aria-hidden="true"></span><header class="daybreak-section-head" data-drift="section"><h2 id="daybreak-projects">Projects</h2><p>Enterprise AI, independent products, and the work behind them.</p></header>
      <ul class="dv-grid" aria-label="Projects">${cards}</ul>
    </section>
    <section id="experience" data-reading-section="experience" class="daybreak-career" aria-labelledby="daybreak-experience">
      <header class="daybreak-section-head" data-drift="section"><h2 id="daybreak-experience">Experience</h2><p>Three roles at Twimbit, from research to owning an AI product.</p></header>
      <div class="daybreak-career-layout"><div class="daybreak-track">${experience.track}</div><ol class="daybreak-roles">${roles.map(entry=>`<li id="${escape(entry.id)}" data-drift="role"><small>${escape(entry.tag)}</small><div><h3>${escape(entry.title)}</h3><p>${escape(entry.summary)}</p>${entry.facts?.[0] ? `<p class="daybreak-role-evidence">${escape(entry.facts[0])}</p>` : ''}</div></li>`).join('')}</ol></div>
    </section>

  </div>`;
  const contactDetails = [
    ['LinkedIn', 'Anshul Ramprasad', linkedInIcon],
    ['GitHub', 'Anshul Mao', githubIcon],
    ['Email', 'anshulramprasad@gmail.com', readingIcon('mail')],
  ];
  const contactLinks = contactDetails.map(([label, name, icon]) => {
    const link = about.links?.find((item) => item.label === label);
    if (!link) return '';
    return `<li><a class="daybreak-contact-link" href="${escape(link.url)}"><span class="daybreak-contact-icon" aria-hidden="true">${icon}</span><span class="daybreak-contact-label"><span>${label}</span><strong>${escape(name)}</strong></span></a></li>`;
  }).join('');
  const resumeHref = resume?.url.replace(/^\.\//, '/');
  const resumeLink = resumeHref ? `<a id="resume" data-reading-section="resume" class="daybreak-resume-download" href="${escape(resumeHref)}"${resumeHref.startsWith('/') && !resumeHref.startsWith('//') ? ' download="Anshul_Ramprasad_Resume.pdf"' : ''}>${readingIcon('download')}<span>Download résumé</span><span class="daybreak-resume-format">PDF</span></a>` : '';
  const contact = `<footer id="contact" data-reading-section="contact" class="daybreak-contact"><div class="bound daybreak-contact-inner" data-drift="contact">
    <div class="daybreak-contact-summary"><h2>Contact</h2><p>Email is the quickest way to reach me about AI product work.</p>${resumeLink}</div>
    <ul class="daybreak-contact-links" aria-label="Contact links" role="list">${contactLinks}</ul>
    </div>${renderFaq(escape)}<div class="bound daybreak-utilities"><a href="/privacy.html">Privacy</a><button type="button" data-analytics-toggle hidden>Analytics on · turn off</button><span data-daybreak-feedback-slot></span><a href="#top">Back to the surface</a></div>${auroraFooter()}</footer>`;
  return { main, contact, switcher: `<button class="daybreak-switch" type="button" role="switch" aria-checked="false" aria-label="Night sky" data-daybreak-switch hidden><span class="daybreak-switch-day">Day</span><span class="daybreak-switch-night">Night</span></button>` };
}
