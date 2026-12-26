import {readdir, readFile} from 'node:fs/promises';
import {daybreakHeader, daybreakFooter, daybreakStyles, DAYBREAK_SURFACE_SCRIPT} from './daybreak-chrome.mjs';

const folder = new URL('../writing/', import.meta.url);
const tags = new Map([['p', 'p'], ['h2', 'h2'], ['quote', 'blockquote']]);
const hasText = value => typeof value === 'string' && value.trim();
const dateFormat = new Intl.DateTimeFormat('en-US', {dateStyle: 'long', timeZone: 'UTC'});

async function readPosts(esc) {
  const posts = [];
  const preview = process.env.VERCEL_ENV === 'preview' || (!process.env.VERCEL_ENV && process.env.BLOG_SAMPLE === '1');
  for (const file of await readdir(folder)) {
    if (!file.endsWith('.json')) continue;
    const sample = file === 'sample.json';
    if (sample && !preview) continue;
    const slug = file.slice(0, -5);
    const {title, summary, date, blocks} = JSON.parse(await readFile(new URL(file, folder), 'utf8'));
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || !hasText(title) || !hasText(summary) ||
        !Array.isArray(blocks) || !blocks.length) throw new Error('Invalid article: ' + file);
    if (!sample && (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date)) throw new Error('Invalid date: ' + file);
    const body = blocks.map(block => {
      const [key] = Object.keys(block);
      const tag = tags.get(key);
      if (!tag || Object.keys(block).length !== 1 || !hasText(block[key])) throw new Error('Invalid block: ' + file);
      return `<${tag}>${esc(block[key])}</${tag}>`;
    }).join('\n');
    const label = sample ? 'Layout preview · Unpublished' : `<time datetime="${date}">${dateFormat.format(new Date(date))}</time>`;
    posts.push({sample, date: sample ? '' : date, route: '/blog/' + slug + '/', title: esc(title), summary: esc(summary), label, body});
  }
  return posts.sort((a, b) => b.date.localeCompare(a.date));
}

export async function renderBlog({write, origin, esc}) {
  const posts = await readPosts(esc);
  const routes = [];
  function page({route, title, summary, sample, date}, content) {
    const url = esc(origin + route);
    if (!sample) routes.push(route);
    return write(route.slice(1) + 'index.html', `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Anshul Ramprasad</title><meta name="description" content="${summary}">
${sample ? '<meta name="robots" content="noindex">' : ''}<link rel="canonical" href="${url}">
<meta property="og:title" content="${title}"><meta property="og:description" content="${summary}">
<meta property="og:url" content="${url}"><meta property="og:type" content="${date ? 'article' : 'website'}">
<meta property="og:image" content="${esc(origin)}/assets/portfolio/daybreak-share.jpg">
<meta name="twitter:card" content="summary_large_image"><link rel="icon" href="/favicon.svg">
${daybreakStyles()}<link rel="stylesheet" href="/blog.css">${DAYBREAK_SURFACE_SCRIPT}</head>
<body class="reading-page daybreak home daybreak-subpage"><a class="skip" href="#main">Skip to content</a>
${daybreakHeader({page: 'blog'})}<main class="journal" id="main" tabindex="-1">${content}</main>
${daybreakFooter()}</body></html>`);
  }
  const list = posts.map(post => `<li><a href="${post.route}"><small>${post.label}</small>
    <h2>${post.title} <span aria-hidden="true">↗</span></h2><p>${post.summary}</p></a></li>`).join('');
  await page({route: '/blog/', title: 'Blog', summary: 'Essays and notes by Anshul Ramprasad.'},
    `<small>Anshul Ramprasad</small><h1>Blog</h1>${list ? '<ul>' + list + '</ul>' : '<p>No essays published yet.</p>'}`);
  for (const post of posts) {
    await page(post, `<a href="/blog/">← Blog</a><article><small>${post.label}</small>
      <h1>${post.title}</h1><p class="lead">${post.summary}</p>${post.body}</article>`);
  }
  return routes;
}
