import fs from 'node:fs/promises';
import path from 'node:path';

const folder = new URL('../writing/', import.meta.url);
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const fields = new Set(['title', 'date', 'topic', 'summary', 'kind', 'original', 'project']);
const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const https = value => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
};
const dateLabel = date => new Intl.DateTimeFormat('en-GB', {dateStyle:'medium', timeZone:'UTC'}).format(new Date(date));
const dateTag = note => note.date ? `<time datetime="${note.date}">${dateLabel(note.date)}</time>` : '';
const routeFor = note => `/blog/${note.slug}/`;
const hrefFor = note => `./${note.slug}/index.html`;

// A tiny, escaped Markdown subset for repository-authored notes; raw HTML is never interpreted.
function inline(line) {
  let offset = 0, html = '';
  for (const match of line.matchAll(/\[([^\]\n]+)\]\(([^)\s]+)\)|\*\*([^*\n]+)\*\*|`([^`\n]+)`/g)) {
    html += esc(line.slice(offset, match.index));
    if (match[1]) {
      const url = https(match[2]);
      html += url ? `<a href="${esc(url)}">${esc(match[1])}</a>` : esc(match[0]);
    } else if (match[3]) html += `<strong>${esc(match[3])}</strong>`;
    else html += `<code>${esc(match[4])}</code>`;
    offset = match.index + match[0].length;
  }
  return html + esc(line.slice(offset));
}
export function parseNote(slug, source) {
  if (!slugPattern.test(slug)) throw Error('Invalid writing slug: ' + slug);
  const parts = /^---\n([\s\S]*?)\n---\n([\s\S]+)$/.exec(source.replace(/\r\n/g, '\n'));
  if (!parts) throw Error('Missing header or body in ' + slug);
  const note = {slug, body:parts[2].trim()};
  for (const line of parts[1].split('\n')) {
    const field = /^([a-z]+):\s*(\S.*)$/.exec(line);
    if (!field || !fields.has(field[1]) || Object.hasOwn(note, field[1])) throw Error('Invalid or duplicate field in ' + slug);
    note[field[1]] = field[2].trim();
  }
  if (!note.title || !note.summary || !note.topic || !note.body || !['linked', 'article'].includes(note.kind)) throw Error('Incomplete note: ' + slug);
  if (note.date && (!/^\d{4}-\d{2}-\d{2}$/.test(note.date) || !Number.isFinite(Date.parse(note.date)) || new Date(note.date).toISOString().slice(0, 10) !== note.date)) throw Error('Invalid date in ' + slug);
  if ((note.kind === 'linked' && !note.original) || (note.original && !https(note.original))) throw Error('A linked note needs a valid HTTPS source: ' + slug);
  if (note.project && !slugPattern.test(note.project)) throw Error('Invalid project in ' + slug);
  return note;
}

export function renderNoteBody(body) {
  return body.split(/\n\s*\n/).map(group => {
    const lines = group.split('\n');
    const heading = lines.length === 1 && /^(##|###) (.+)$/.exec(lines[0]);
    if (heading) return `<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`;
    const listFor = (mark, type) => lines.every(line => mark.test(line)) && `<${type}>${lines.map(line => '<li>' + inline(line.replace(mark, '')) + '</li>').join('')}</${type}>`;
    return listFor(/^[-*] /, 'ul') || listFor(/^\d+\. /, 'ol') || `<p>${inline(lines.join(' '))}</p>`;
  }).join('\n');
}

export async function readFieldNotes() {
  const names = (await fs.readdir(folder)).filter(name => name.endsWith('.md') && name !== 'README.md');
  const notes = await Promise.all(names.map(async name => parseNote(name.slice(0, -3), await fs.readFile(new URL(name, folder), 'utf8'))));
  return notes.sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.title.localeCompare(b.title));
}
export const fieldNoteFiles = notes => ['blog/index.html', ...notes.map(note => `blog/${note.slug}/index.html`)];

const signal = `<svg aria-hidden="true" viewBox="0 0 120 60" fill="none"><path d="M4 35h26l10-19 13 35 12-26 7 10h44"/><path d="M4 50h112M4 10h112" opacity=".32"/><circle cx="96" cy="35" r="9"/></svg>`;
const label = note => `<span class="fn-topic">${esc(note.topic)}</span>${dateTag(note)}`;
const card = (note, n) => `<li><article class="fn-card"><span class="fn-card-plate" aria-hidden="true"><b>NOTE ${String(n + 1).padStart(2, '0')}</b>${signal}</span><div class="fn-card-copy"><div class="fn-meta">${label(note)}</div><h2><a href="${hrefFor(note)}">${esc(note.title)}</a></h2><p>${esc(note.summary)}</p><span class="fn-card-label">${note.kind === 'linked' ? 'Overview and original post' : 'Article'} <span aria-hidden="true">↗</span></span></div></article></li>`;
const topLink = `<a href="./blog/index.html" class="fn-home-link"><span>FIELD NOTES</span><strong>Read the writing</strong><span aria-hidden="true">↗</span></a>`;

// Use the existing portfolio navigation; no new script or hero coupling.
export const fieldNotesNav = nav => (prefix, home) => nav(prefix, home).replace('</ul></nav>', `<li class="fn-nav-item"><a href="${prefix}blog/index.html" style="--tint:#84eed2">Writing</a></li></ul></nav>`);

// Keep the homepage hero and existing project sections untouched. The launch link sits after selected work.
export function addFieldNotesEntry(home) {
  const start = home.indexOf('<section id="projects"');
  const projectsEnd = start < 0 ? -1 : home.indexOf('</section>', start);
  if (projectsEnd < 0) throw Error('Missing project section for Field Notes link');
  const next = projectsEnd + '</section>'.length;
  return home.slice(0, next) + `<aside class="fn-home" aria-label="Writing">${topLink}</aside>` + home.slice(next);
}

export async function renderFieldNotes({out, notes, write, document, dive, person, origin, projects}) {
  const stylesheet = await fs.readFile(new URL('./templates/field-notes.css', import.meta.url));
  await fs.writeFile(path.join(out, 'field-notes.css'), stylesheet);
  const head = prefix => `<link rel="stylesheet" href="${prefix}field-notes.css">`;
  const intro = 'Practical notes on building AI products, what worked, and what broke when I tried them.';
  const index = `<div class="fn-shell"><nav class="fn-return" aria-label="Breadcrumb"><a href="../profile.html">← Portfolio</a></nav><header class="fn-head"><p class="fn-kicker"><i aria-hidden="true"></i> Writing log</p><h1>Field Notes</h1><p>${intro}</p></header><ol class="fn-list" aria-label="Published writing">${notes.map(card).join('')}</ol></div>`;
  await write('blog/index.html', document({title:'Field Notes · Anshul Ramprasad', description:intro, route:'/blog/', prefix:'../', main:index, page:'writing', extraHead:head('../'), dive, structured:[person, {'@context':'https://schema.org','@type':'Blog',name:'Field Notes',description:intro,url:origin + '/blog/'}]}));
  for (const note of notes) {
    const project = projects.find(item => item.id === note.project);
    if (note.project && !project) throw Error('Unknown note project: ' + note.project);
    const originLink = note.original ? `<a class="fn-button" href="${esc(https(note.original))}">Read the original on ${/^https:\/\/www\.linkedin\.com\//.test(note.original) ? 'LinkedIn' : 'the source site'} <span aria-hidden="true">↗</span></a>` : '';
    const related = project ? `<a href="../../projects/${project.id}/index.html">View the ${esc(project.title)} project</a>` : '';
    const main = `<div class="fn-shell fn-article"><nav class="fn-return" aria-label="Breadcrumb"><a href="../index.html">← All Field Notes</a></nav><article><header class="fn-head"><p class="fn-kicker"><i aria-hidden="true"></i> ${note.kind === 'linked' ? 'From the archive · Overview' : 'Field Note'}</p><h1>${esc(note.title)}</h1><p>${esc(note.summary)}</p><div class="fn-meta">${label(note)}</div></header><div class="fn-prose">${renderNoteBody(note.body)}</div><footer class="fn-actions">${originLink}${related}</footer></article></div>`;
    const route = routeFor(note);
    const article = {'@context':'https://schema.org','@type':note.kind === 'article' ? 'BlogPosting' : 'WebPage',headline:note.title,description:note.summary,url:origin + route,author:{'@id':person['@id']},...(note.date ? {datePublished:note.date} : {}),...(note.original ? {citation:note.original} : {})};
    await write(`blog/${note.slug}/index.html`, document({title:note.title + ' · Field Notes', description:note.summary, route, main, page:'writing', extraHead:head('../../'), dive, structured:[person, article]}));
  }
  return ['/blog/', ...notes.map(routeFor)];
}
