import { auroraFooter } from './aurora-footer.mjs';
import { accentStyle, portfolioCareerTrack, PROJECT_ICONS } from './render-dive.mjs';
import { readingIcon } from './reading-icons.mjs';

const sun = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3m-3-7-2 2M7 17l-2 2m0-14 2 2m10 10 2 2"/></svg>';
const moon = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M20.5 15A8.8 8.8 0 0 1 9 3.5 8.8 8.8 0 1 0 20.5 15Z"/></svg>';
const wave = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 9c3.3 0 3.3-3 6.7-3s3.3 3 6.6 3 3.4-3 6.7-3M2 15c3.3 0 3.3-3 6.7-3s3.3 3 6.6 3 3.4-3 6.7-3"/></svg>';
const down = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 4v15m-5-5 5 5 5-5"/></svg>';

export function renderDaybreakHome({ content, image, escape, home, lab }) {
  const about = content.about.entries.find((e) => e.id === 'overview');
  const roles = [...content.experience.entries].sort((a,b) => (b.start ?? '').localeCompare(a.start ?? ''));
  const resume = content.resume.entries[0].links.find((link) => link.download);
  const experience = portfolioCareerTrack(roles, escape);
  const known = {rae:'rae',reengage:'reengage',wattmana:'wattmana-my-use',sage:'sage','ocean-world':'ocean-world'};
  const cards = content.projects.entries.map((entry,i) => {
    const featured = i < 2;
    const [kind, status] = entry.tag.split(' · ');
    const art = entry.id === 'wattmana'
      ? image('wattmana-home') + image('wattmana-my-use')
      : known[entry.id]
        ? image(known[entry.id], false, '(max-width: 650px) 86vw, (max-width: 1100px) 46vw, 560px')
        : '<span class="daybreak-code" aria-hidden="true">' + readingIcon('code') + '</span>';
    return `<li id="file-${entry.id}" class="project project-${entry.id} dv-find-item${featured ? ' dv-find-item--featured' : ''}" data-drift="card" style="--order:${i % 3};${accentStyle(entry.id)}">
      <a class="dv-find text-link" href="${home}${entry.id}/">
        <span class="dv-find-art">${art}</span>
        <span class="dv-find-text"><span class="dv-find-kind">${readingIcon(PROJECT_ICONS[entry.id])}${escape(kind)}</span><strong>${escape(entry.title)}</strong><span class="dv-find-line">${escape(entry.summary)}</span></span>
        <span class="dv-find-foot">${status ? `<span class="dv-chip">${escape(status)}</span>` : ''}<span class="dv-find-open">Read case study</span></span>
      </a></li>`;
  }).join('');
  const film = (preset) => {
    const prefix = lab + 'daybreak-media/' + preset;
    return `<div class="shore-scene" data-scene="${preset}" aria-hidden="true">
      <img class="shore-image" src="${prefix}.webp" srcset="${prefix}-small.webp 900w, ${prefix}.webp 1440w" sizes="(max-width: 760px) 900px, 100vw" alt="" width="1440" height="900"${preset==='dawn'?' fetchpriority="high"':''}>
      <video class="shore-film" data-daybreak-film="${prefix}.mp4" muted playsinline loop preload="none" disablepictureinpicture disableremoteplayback tabindex="-1" aria-hidden="true"></video>
    </div>`;
  };
  const main = `<div class="daybreak-waterline" data-daybreak-waterline>
    <div class="daybreak-camera" aria-hidden="true">
      <div class="daybreak-camera-air" data-daybreak-air>
        ${film('dawn')}<template data-daybreak-night>${film('night')}</template>
        <div class="daybreak-ambient" data-daybreak-ambient>
          <i class="daybreak-cloud-shade"></i><i class="daybreak-water-glints"></i>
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
    <section class="shore" aria-labelledby="daybreak-title">
      <div class="shore-copy"><p>AI product manager · Kuala Lumpur</p><h1 id="daybreak-title">Between dives,<br>I build AI products.</h1>
        <div class="shore-actions"><a class="daybreak-action daybreak-action--solid dive-link" href="/ocean.html">${wave} Dive in</a><a class="daybreak-action work-link" href="#work">Explore projects ${down}</a></div>
      </div>
      <button class="daybreak-action shore-motion" type="button" aria-label="Pause ocean motion" aria-pressed="false" data-daybreak-motion hidden>
        <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><path class="shore-motion-pause" d="M7 5v14m10-14v14" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2"/><path class="shore-motion-play" d="M8 5l12 7-12 7Z" fill="currentColor"/></svg>
      </button>
    </section>
  </div>
  <div class="daybreak-descent" aria-hidden="true"><div class="daybreak-descent-sea"></div><i></i></div>
  <div class="bound daybreak-reading">
    <p class="daybreak-intro">I’m Anshul. I work with sales teams to find where they get stuck, then build and test AI tools with them.</p>
    <section id="work" aria-labelledby="daybreak-projects"><header class="daybreak-section-head" data-drift="section"><h2 id="daybreak-projects">Projects</h2><p>Enterprise AI, independent products, and the work behind them.</p></header>
      <ul class="dv-grid" aria-label="Projects">${cards}</ul>
    </section>
    <section id="experience" class="daybreak-career" aria-labelledby="daybreak-experience">
      <header class="daybreak-section-head" data-drift="section"><h2 id="daybreak-experience">Experience</h2><p>Three roles at Twimbit, from research to owning an AI product.</p></header>
      <div class="daybreak-track" data-drift="track">${experience.track}</div>
      <ol class="daybreak-roles">${roles.map(entry=>`<li id="${escape(entry.id)}" data-drift="role"><small>${escape(entry.tag)}</small><div><h3>${escape(entry.title)}</h3><p>${escape(entry.summary)}</p></div></li>`).join('')}</ol>
    </section>
    <section id="about" class="letter" aria-labelledby="daybreak-about">
      <div data-drift="section"><h2 id="daybreak-about">About</h2><p>I’ve been diving since I was ten. When I wanted to build a portfolio, I started with the place I feel most at home.</p><p>Away from my desk, I climb, play basketball and look for the next chance to get back underwater.</p><a class="daybreak-action" href="${home}ocean-world/">How I built the ocean</a></div>
      <figure class="daybreak-portrait" data-drift="portrait">${image('overview',false,'(max-width: 760px) 72vw, 420px')}</figure>
    </section>
  </div>`;
  const contactLinks = (about.links ?? []).map(link => `<a class="daybreak-action${link.url.startsWith('mailto:')?' daybreak-action--solid':''}" href="${escape(link.url)}">${link.url.startsWith('mailto:')?'Email':escape(link.label)}</a>`);
  const contact = `<footer id="contact" class="daybreak-contact"><div class="bound daybreak-contact-inner" data-drift="contact"><div><h2>Contact</h2><p>Email is the quickest way to reach me about AI product work.</p></div><div class="daybreak-contact-links" aria-label="Contact links">${contactLinks.join('')}${resume ? `<a class="daybreak-action" href="${escape(resume.url.replace(/^\.\//,'/'))}">Résumé</a>` : ''}</div></div>${auroraFooter()}</footer>`;
  return { main, contact, switcher: `<button class="daybreak-action daybreak-switch" type="button" role="switch" aria-checked="false" aria-label="Night sky" data-daybreak-switch hidden><span class="daybreak-switch-day">${sun}<span>Day</span></span><span class="daybreak-switch-night">${moon}<span>Night</span></span></button>` };
}
