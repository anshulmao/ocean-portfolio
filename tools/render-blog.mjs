import {copyFile, mkdir, readdir, readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {daybreakHeader, daybreakFooter, daybreakStyles, DAYBREAK_ASSETS, DAYBREAK_SURFACE_SCRIPT, galleryControls} from './daybreak-chrome.mjs';

import {loadNarration, renderNarration} from './blog-narration.mjs';

const folder = new URL('../writing/', import.meta.url);
const tags = new Map([['p', 'p'], ['h2', 'h2'], ['quote', 'blockquote']]);
const hasText = value => typeof value === 'string' && value.trim();
const dateFormat = new Intl.DateTimeFormat('en-US', {dateStyle: 'long', timeZone: 'UTC'});

const httpsURL = value => hasText(value) && URL.canParse(value) && new URL(value).protocol === 'https:';
const imageName = /^[a-z0-9][a-z0-9_-]*\.(webp|jpg|jpeg|png|avif)$/i;

function resolveImage({src, width, height, alt}, {esc, file, media}) {
  const local = hasText(src) && imageName.test(src);
  const portfolio = hasText(src) && src.startsWith('/assets/portfolio/') && imageName.test(src.slice('/assets/portfolio/'.length));
  if ((!local && !portfolio) || ![width, height].every(size => Number.isInteger(size) && size > 0) || !hasText(alt)) {
    throw new Error('Invalid image: ' + file);
  }
  if (local) media.add(src);
  return {url: esc(local ? '/blog/media/' + src : src), width, height, alt: esc(alt)};
}

function renderThumbnail(thumbnail, options) {
  if (!thumbnail) return '';
  const {url, width, height, alt} = resolveImage(thumbnail, options);
  return `<img class="journal-thumbnail" src="${url}" width="${width}" height="${height}" alt="${alt}" loading="lazy" decoding="async">`;
}

function renderImages(images, {esc, file, media, position}) {
  const id = 'blog-image-caption-' + position;
  const figures = images.map(({src, width, height, alt, caption, source, kind}) => {
    if (!hasText(caption) || (source && (!httpsURL(source.url) || !hasText(source.label))) || (kind !== undefined && kind !== 'sage')) {
      throw new Error('Invalid image: ' + file);
    }
    const {url} = resolveImage({src, width, height, alt}, {esc, file, media});
    return `<figure data-screen-slide${kind === 'sage' ? ' data-blog-figure="sage"' : ''}>
<a class="screen-view" href="${url}"><img src="${url}" width="${width}" height="${height}" loading="lazy" decoding="async" alt="${esc(alt)}"></a>
<figcaption><strong>${esc(caption)}</strong>${source ? `<span><a href="${esc(source.url)}">${esc(source.label)}</a></span>` : ''}</figcaption>
</figure>`;
  }).join('');
  const controls = galleryControls(images.length);
  return `<div class="case-gallery" data-blog-gallery${images.length === 1 ? ' data-blog-single' : ''}>
<div class="screen-strip"${images.length > 1 ? ' tabindex="0" role="group" aria-label="Article screenshots"' : ''}>${figures}</div>${controls}
<dialog class="screen-lightbox" aria-labelledby="${id}">
<div class="screen-lightbox-bar"><a class="screen-original" target="_blank" rel="noopener noreferrer">Open original</a>
<form method="dialog"><button type="submit" data-screen-close>Close image</button></form></div>
<div class="screen-lightbox-content"></div><p id="${id}" data-screen-caption></p>
</dialog></div>`;
}

function renderBlock(block, options) {
  const {esc, file} = options;
  const keys = Object.keys(block);
  const [key] = keys;
  const value = block[key];
  if (keys.length === 2 && hasText(block.p) && (block.inlineLink || block.inlineLinks)) {
    const links = block.inlineLink ? [block.inlineLink] : block.inlineLinks;
    if (!Array.isArray(links) || !links.length) throw new Error('Invalid inline links: ' + file);
    const positions = links.map(({label, url, strong}) => {
      const at = hasText(label) ? block.p.indexOf(label) : -1;
      if (at < 0 || !httpsURL(url) || (strong !== undefined && typeof strong !== 'boolean')) throw new Error('Invalid inline link: ' + file);
      return {at, label, url, strong};
    }).sort((a, b) => a.at - b.at);
    let end = 0, html = '';
    for (const {at, label, url, strong} of positions) {
      if (at < end) throw new Error('Overlapping inline links: ' + file);
      const linkText = strong ? `<strong>${esc(label)}</strong>` : esc(label);
      html += esc(block.p.slice(end, at)) + `<a href="${esc(url)}">${linkText}</a>`;
      end = at + label.length;
    }
    return `<p>${html}${esc(block.p.slice(end))}</p>`;
  }
  if (keys.length === 1) {
    if (tags.has(key) && hasText(value)) return `<${tags.get(key)}>${esc(value)}</${tags.get(key)}>`;
    if (key === 'link' && hasText(value?.label) && httpsURL(value?.url)) {
      if (value.icon !== undefined && value.icon !== 'linkedin') throw new Error('Invalid link icon: ' + file);
      const icon = value.icon === 'linkedin' ? '<svg class="journal-linkedin-icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="currentColor"><path d="M20.5 2h-17A1.5 1.5 0 0 0 2 3.5v17A1.5 1.5 0 0 0 3.5 22h17a1.5 1.5 0 0 0 1.5-1.5v-17A1.5 1.5 0 0 0 20.5 2ZM8 19H5V9h3v10ZM6.5 7.8a1.7 1.7 0 1 1 0-3.4 1.7 1.7 0 0 1 0 3.4ZM19 19h-3v-5c0-1.3-.5-2-1.6-2-1.2 0-1.8.8-1.8 2v5h-3V9h2.9v1.3A3.4 3.4 0 0 1 15.4 9c2.3 0 3.6 1.4 3.6 4.2V19Z"/></svg>' : '';
      return icon
        ? `<p class="journal-social-link"><a href="${esc(value.url)}">${icon}<span>${esc(value.label)}</span></a></p>`
        : `<p><a href="${esc(value.url)}">${esc(value.label)}</a></p>`;
    }
    if (key === 'images' && Array.isArray(value) && value.length) return renderImages(value, options);
  }
  throw new Error('Invalid block: ' + file);
}

async function readPosts(esc) {
  const posts = [];
  const preview = process.env.VERCEL_ENV === 'preview' || (!process.env.VERCEL_ENV && process.env.BLOG_DRAFTS === '1');
  for (const file of await readdir(folder)) {
    if (!file.endsWith('.json')) continue;
    const slug = file.slice(0, -5);
    const article = JSON.parse(await readFile(new URL(file, folder), 'utf8'));
    const {title, summary, date, draft = false, project, thumbnail, featuredLink, blocks} = article;
    if (draft && !preview) continue;
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || !hasText(title) || !hasText(summary) ||
        !Array.isArray(blocks) || !blocks.length) throw new Error('Invalid article: ' + file);
    if (!draft && (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date)) throw new Error('Invalid date: ' + file);
    const media = new Set();
    const thumbnailHTML = renderThumbnail(thumbnail, {esc, file, media});
    if (featuredLink && (!hasText(featuredLink.label) || !hasText(featuredLink.intro) || !httpsURL(featuredLink.url))) {
      throw new Error('Invalid featured link: ' + file);
    }
    const action = featuredLink ? `<p>${esc(featuredLink.intro)}</p><p><a class="daybreak-action daybreak-action--solid" href="${esc(featuredLink.url)}">${esc(featuredLink.label)}</a></p>` : '';
    const body = blocks.map((block, position) => renderBlock(block, {esc, file, media, position})).join('\n');
    const label = draft ? 'Review draft · Anshul Ramprasad' : `<time datetime="${date}">${dateFormat.format(new Date(date))}</time>`;
    const narration = await loadNarration({post: article, slug, folder});
    posts.push({draft, project, media, narration, thumbnail: thumbnailHTML, hasImages: blocks.some(block => block.images), date: draft ? '' : date, route: '/blog/' + slug + '/', title: esc(title), summary: esc(summary), label, body, action});
  }
  return posts.sort((a, b) => b.date.localeCompare(a.date));
}

export async function renderBlog({out, write, origin, esc}) {
  const posts = await readPosts(esc);
  const media = new Set(posts.flatMap(post => [...post.media]));
  if (media.size) {
    const target = join(out, 'blog', 'media');
    await mkdir(target, {recursive: true});
    await Promise.all([...media].map(file => copyFile(new URL('media/' + file, folder), join(target, file))));
  }
  const narrationMedia = posts.flatMap(post => post.narration?.tracks ?? []).filter(track => track.local);
  if (narrationMedia.length) {
    const target = join(out, 'blog', 'audio');
    await mkdir(target, {recursive: true});
    await Promise.all(narrationMedia.map(({filename}) => copyFile(new URL('audio/' + filename, folder), join(target, filename))));
  }
  if (posts.some(post => post.narration)) await copyFile(new URL('../design/four-directions/blog-narration.js', import.meta.url), join(out, 'blog-narration.js'));
  const routes = [];
  function page({route, title, summary, draft, hasImages = false, narration}, content) {
    const url = esc(origin + route);
    const writingPage = route === '/blog/' ? 'index' : route === '/blog/narration-credits/' ? '' : 'article';
    const analytics = '<script type="module" src="' + DAYBREAK_ASSETS + 'landing-analytics.js"></script>';
    if (!draft || route === '/blog/') routes.push(route);
    return write(route.slice(1) + 'index.html', `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Anshul Ramprasad</title><meta name="description" content="${summary}">
${draft ? '<meta name="robots" content="noindex">' : ''}<link rel="canonical" href="${url}">
<meta property="og:title" content="${title}"><meta property="og:description" content="${summary}">
<meta property="og:url" content="${url}"><meta property="og:type" content="${route === '/blog/' ? 'website' : 'article'}">
<meta property="og:image" content="${esc(origin)}/assets/portfolio/daybreak-share.jpg">
<meta name="twitter:card" content="summary_large_image"><link rel="icon" href="/favicon.svg">
${daybreakStyles({project: hasImages})}<link rel="stylesheet" href="/blog.css">${analytics}${DAYBREAK_SURFACE_SCRIPT}${narration ? '<script type="module" src="/blog-narration.js"></script>' : ''}</head>
<body class="reading-page daybreak home daybreak-subpage daybreak-blog${writingPage ? '' : ' daybreak-utility'}"${writingPage ? ` data-writing-page="${writingPage}"` : ''}><a class="skip" href="#main">Skip to content</a>
${daybreakHeader({page: route === '/blog/' ? 'blog' : 'article'})}<main class="journal" id="main" tabindex="-1"${writingPage === 'index' ? ' data-reading-section="writing"' : ''}>${content}</main>
${daybreakFooter()}</body></html>`);
  }
  const list = posts.map(post => `<li><a class="journal-post-link${post.thumbnail ? ' journal-post-link--thumbnail' : ''}" href="${post.route}"><div class="journal-post-copy"><small>${post.label}</small>
    <h2>${post.title}</h2><p>${post.summary}</p></div>${post.thumbnail}</a></li>`).join('');
  await page({route: '/blog/', title: 'Writing', summary: 'Essays and notes by Anshul Ramprasad.', draft: posts.some(post => post.draft)},
    `<small>Anshul Ramprasad</small><h1>Writing</h1>${list ? '<ul>' + list + '</ul>' : '<p>No essays published yet.</p>'}`);
  for (const post of posts) {
    await page(post, `<a href="/blog/">← Writing</a><article data-reading-section="article"${post.project ? ` data-blog-project="${esc(post.project)}"` : ''}><small>${post.label}</small>
      <h1>${post.title}</h1>${renderNarration(post.narration, esc)}${post.action}${post.body}${post.narration ? '<p class="narration-credit"><a href="/blog/narration-credits/">Narration credits</a></p>' : ''}</article>`);
  }
  if (posts.some(post => post.narration)) {
    await page({route: '/blog/narration-credits/', title: 'Narration credits', summary: 'Credits for the generated stock-voice article audio.', draft: false},
      `<a href="/blog/">← Writing</a><article><h1>Narration credits</h1>
      <p>Article audio is AI-generated from the written article using the official <a href="https://kyutai.org/pocket-tts/">Pocket TTS</a> model by Kyutai. The voices are stock presets, not recordings of the author or statements by the original voice actors. The no-cloning model weights are released under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.</p>
      <h2>Paul</h2><p>Junichi Yamagishi, Christophe Veaux and Kirsten MacDonald (2019), <a href="https://doi.org/10.7488/ds/2645">CSTR VCTK Corpus v0.92</a>, University of Edinburgh, Centre for Speech Technology Research. Kyutai’s <a href="https://huggingface.co/kyutai/tts-voices/blob/main/vctk/p259_023_enhanced.wav">Paul preset source, p259</a>, is distributed under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. This article narration is generated from the official stock embedding and audio-normalized, not the source recording.</p>
      <h2>Jane</h2><p>Junichi Yamagishi, Christophe Veaux and Kirsten MacDonald (2019), <a href="https://doi.org/10.7488/ds/2645">CSTR VCTK Corpus v0.92</a>, University of Edinburgh, Centre for Speech Technology Research. Kyutai’s <a href="https://huggingface.co/kyutai/tts-voices/blob/main/vctk/p339_023_enhanced.wav">Jane preset source, p339</a>, is distributed under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. This article narration is generated from the official stock embedding and audio-normalized, not the source recording.</p>
      <p><a href="https://huggingface.co/kyutai/pocket-tts-without-voice-cloning">Model and preset catalog</a> · <a href="https://huggingface.co/kyutai/tts-voices">Voice licenses</a>.</p></article>`);
  }
  const relatedWriting = new Map();
  for (const {project, route, title} of posts) {
    if (!project) continue;
    const links = relatedWriting.get(project) ?? [];
    links.push({route, title});
    relatedWriting.set(project, links);
  }
  return {routes, relatedWriting};
}
