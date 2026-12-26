import {copyFile, mkdir, readdir, readFile} from 'node:fs/promises';
import {daybreakHeader, daybreakFooter, daybreakStyles, DAYBREAK_SURFACE_SCRIPT} from './daybreak-chrome.mjs';

const folder = new URL('../writing/', import.meta.url);
const tags = new Map([['p', 'p'], ['h2', 'h2'], ['quote', 'blockquote']]);
const hasText = value => typeof value === 'string' && value.trim();
const dateFormat = new Intl.DateTimeFormat('en-US', {dateStyle: 'long', timeZone: 'UTC'});

const figures = {
  legends: {
    src: '/blog/media/basketball-legends-2016.webp', width: 690, height: 414,
    alt: 'Two big-headed players on an indoor basketball court with the score and clock overhead.',
    caption: 'Basketball Legends (2016). Screenshot from the Y8 launch announcement.',
    source: 'https://forum.y8.com/t/basketball-legends/1741',
  },
  gameplay: {
    src: '/assets/portfolio/rim-rush-gameplay.jpg', width: 1400, height: 900,
    alt: 'Four players on Rim Rush’s rooftop court with shot controls along the bottom.',
    caption: 'Rim Rush. A two-on-two match on the rooftop court.',
  },
  tactics: {
    src: '/assets/portfolio/rim-rush-tactics.jpg', width: 1400, height: 900,
    alt: 'Rim Rush tactics menu with separate options for your teammate and the opponent.',
    caption: 'Rim Rush. Choose how your teammate plays on offence and defence.',
  },
  teams: {
    src: '/assets/portfolio/rim-rush-teams.jpg', width: 1400, height: 900,
    alt: 'A player card for Volt with stat bars and teammate choices in Rim Rush.',
    caption: 'Rim Rush. Player ratings are visible when choosing a team.',
  },
};

function renderBlock(block, esc, file) {
  const keys = Object.keys(block);
  const [key] = keys;
  const value = block[key];
  if (keys.length === 1) {
    if (tags.has(key) && hasText(value)) return `<${tags.get(key)}>${esc(value)}</${tags.get(key)}>`;
    if (key === 'link' && hasText(value?.label) && URL.canParse(value?.url) && new URL(value.url).protocol === 'https:') {
      return `<p><a href="${esc(value.url)}">${esc(value.label)}</a></p>`;
    }
    if (key === 'figures' && Array.isArray(value) && value.length && value.every(id => Object.hasOwn(figures, id))) {
      return `<div class="journal-figures">${value.map(id => {
        const {src, width, height, alt, caption, source} = figures[id];
        return `<figure><img src="${src}" width="${width}" height="${height}" loading="lazy" decoding="async" alt="${esc(alt)}">
<figcaption>${source ? `<a href="${source}">${esc(caption)}</a>` : esc(caption)}</figcaption></figure>`;
      }).join('')}</div>`;
    }
  }
  throw new Error('Invalid block: ' + file);
}

async function readPosts(esc) {
  const posts = [];
  const preview = process.env.VERCEL_ENV === 'preview' || (!process.env.VERCEL_ENV && process.env.BLOG_DRAFTS === '1');
  for (const file of await readdir(folder)) {
    if (!file.endsWith('.json')) continue;
    const slug = file.slice(0, -5);
    const {title, summary, date, draft = false, blocks} = JSON.parse(await readFile(new URL(file, folder), 'utf8'));
    if (draft && !preview) continue;
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || !hasText(title) || !hasText(summary) ||
        !Array.isArray(blocks) || !blocks.length) throw new Error('Invalid article: ' + file);
    if (!draft && (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date)) throw new Error('Invalid date: ' + file);
    const body = blocks.map(block => renderBlock(block, esc, file)).join('\n');
    const label = draft ? 'Review draft · Anshul Ramprasad' : `<time datetime="${date}">${dateFormat.format(new Date(date))}</time>`;
    posts.push({draft, date: draft ? '' : date, route: '/blog/' + slug + '/', title: esc(title), summary: esc(summary), label, body});
  }
  return posts.sort((a, b) => b.date.localeCompare(a.date));
}

export async function renderBlog({out, write, origin, esc}) {
  const posts = await readPosts(esc);
  if (posts.some(post => post.body.includes(figures.legends.src))) {
    const media = new URL('media/basketball-legends-2016.webp', folder);
    const target = out + '/blog/media';
    await mkdir(target, {recursive: true});
    await copyFile(media, target + '/basketball-legends-2016.webp');
  }
  const routes = [];
  function page({route, title, summary, draft}, content) {
    const url = esc(origin + route);
    if (!draft || route === '/blog/') routes.push(route);
    return write(route.slice(1) + 'index.html', `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Anshul Ramprasad</title><meta name="description" content="${summary}">
${draft ? '<meta name="robots" content="noindex">' : ''}<link rel="canonical" href="${url}">
<meta property="og:title" content="${title}"><meta property="og:description" content="${summary}">
<meta property="og:url" content="${url}"><meta property="og:type" content="${route === '/blog/' ? 'website' : 'article'}">
<meta property="og:image" content="${esc(origin)}/assets/portfolio/daybreak-share.jpg">
<meta name="twitter:card" content="summary_large_image"><link rel="icon" href="/favicon.svg">
${daybreakStyles()}<link rel="stylesheet" href="/blog.css">${DAYBREAK_SURFACE_SCRIPT}</head>
<body class="reading-page daybreak home daybreak-subpage"><a class="skip" href="#main">Skip to content</a>
${daybreakHeader({page: route === '/blog/' ? 'blog' : 'article'})}<main class="journal" id="main" tabindex="-1">${content}</main>
${daybreakFooter()}</body></html>`);
  }
  const list = posts.map(post => `<li><a href="${post.route}"><small>${post.label}</small>
    <h2>${post.title}</h2><p>${post.summary}</p></a></li>`).join('');
  await page({route: '/blog/', title: 'Blog', summary: 'Essays and notes by Anshul Ramprasad.', draft: posts.some(post => post.draft)},
    `<small>Anshul Ramprasad</small><h1>Blog</h1>${list ? '<ul>' + list + '</ul>' : '<p>No essays published yet.</p>'}`);
  for (const post of posts) {
    await page(post, `<a href="/blog/">← Blog</a><article><small>${post.label}</small>
      <h1>${post.title}</h1>${post.body}</article>`);
  }
  return routes;
}
