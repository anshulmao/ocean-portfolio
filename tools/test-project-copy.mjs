// Content contracts for both reading and immersive portfolio cases.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PORTFOLIO_CONTENT, projectSections} from '../ocean-refined/portfolio-content.js';
import {renderBlog} from './render-blog.mjs';

for (const entry of PORTFOLIO_CONTENT.projects.entries) {
  const sections = projectSections(entry);
  assert.deepEqual(sections.map(section => section.label), ['The product', 'My contribution'], entry.id);
  assert.ok(sections.every(section => section.paragraphs.length && section.paragraphs.every(({text}) => typeof text === 'string' && text.trim())), entry.id);
}
const rimRush = JSON.parse(await readFile(new URL('../writing/rim-rush.json', import.meta.url), 'utf8'));
const expectedImageCaptions = rimRush.blocks.flatMap(block => (block.images ?? []).map(image => image.caption));
const output = await mkdtemp(join(tmpdir(), 'blog-copy-'));
try {
  const rendered = new Map();
  await renderBlog({out: output, write: (route, html) => rendered.set(route, html), origin: 'https://example.test', esc: String});
  const article = rendered.get('blog/rim-rush/index.html');
  assert.match(rendered.get('blog/index.html'), /<h1>Writing<\/h1>/);
  assert.equal((article.match(/>Play Rim Rush<\/a>/g) ?? []).length,1);
  assert.ok(article.indexOf('>Play Rim Rush</a>') < article.indexOf('Back in school'));
  assert.match(article,/would play <a href="https:\/\/www\.y8\.com\/games\/basketball_legends">Basketball Legends<\/a>/);
  for (const caption of expectedImageCaptions) assert.ok(article.includes(caption), caption);
} finally {
  await rm(output, {recursive: true, force: true});
}
console.log('Shared project copy, Writing index, article links and captions passed.');
