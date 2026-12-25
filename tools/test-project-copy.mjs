// What every built project page has to say, read from dist. Run after npm run build; it needs no browser.
// A page opens with the product and my contribution, shows what changed (or the highlights, for a project with no
// measured outcome) with the same facts the ocean's archive lists, then the screens and the links.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {PORTFOLIO_CONTENT, PORTFOLIO_MEDIA} from '../ocean-refined/portfolio-content.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const text = (html) => html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replace(/\s+/g, ' ').trim();
for (const entry of PORTFOLIO_CONTENT.projects.entries) {
  const html = await fs.readFile(path.join(root, 'dist/projects', entry.id, 'index.html'), 'utf8');
  const main = /<main\b[\s\S]*<\/main>/.exec(html)[0];
  const screens = new Set([entry.readingCover, entry.id, ...(entry.gallery ?? []), ...(entry.readingGalleryExtras ?? [])].map(id => PORTFOLIO_MEDIA[id]?.src).filter(Boolean));
  const expected = ['The product', 'My contribution', entry.outcome ? 'Outcome' : 'Highlights',
    ...(screens.size ? [entry.id === 'ocean-world' ? 'Inside the world' : 'Project images'] : []), 'Links'];
  assert.deepEqual([...main.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/g)].map(([, heading]) => text(heading)), expected, `${entry.id}: project sections must stay concise and in order`);
  assert.doesNotMatch(main, /What it is|My role|Examples of my work|The takeaway|What came out of it|The decision|Source &amp; scope/, `${entry.id}: a retired heading is back`);
  const words = text(main);
  for (const line of [entry.title, entry.line, entry.product, entry.contribution, entry.outcome, ...entry.facts].filter(Boolean)) {
    assert.ok(words.includes(line), `${entry.id}: the page lost "${line}"`);
  }
  assert.equal([...main.matchAll(/<figure data-screen-slide\b/g)].length, screens.size, `${entry.id}: one slide per screen`);
  if (entry.id === 'wattmana') {
    const slides = [...main.matchAll(/<a class="screen-view" href="([^"]+)"/g)].map(([, href]) => href);
    assert.equal(slides.length, 4, 'WattMana must show only the four current screens');
    assert.equal(new Set(slides).size, 4, 'WattMana screens must not repeat');
    assert.doesNotMatch(html, /\/wattmana\.png/);
    await assert.rejects(fs.access(path.join(root, 'dist/assets/portfolio/wattmana.png')));
  }
}
console.log(`Project copy passed: ${PORTFOLIO_CONTENT.projects.entries.length} pages open with the product and my contribution, then the outcome or highlights, screens and links.`);
