// The words that say who this is are written once, in ocean-refined/portfolio-content.js (IDENTITY). This test fails
// when a page says them differently: the reading site's pages, rendered here from the same functions the build calls,
// and the ocean's own page, read from its source. It needs no build and no browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {test} from 'node:test';
import {IDENTITY, FAQ, PORTFOLIO_CONTENT, PORTFOLIO_MEDIA} from '../ocean-refined/portfolio-content.js';
import {renderDaybreakHome} from './render-daybreak.mjs';
import {daybreakHeader, daybreakUtilityPage} from './daybreak-chrome.mjs';
import {diveRenderer} from './render-dive.mjs';
import {privacyPage, notFoundPage} from './utility-pages.mjs';

const escape = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const text = (html) => html.replace(/<(script|style|svg|template)\b[\s\S]*?<\/\1>/g, ' ').replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, ' ')
  .replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&rarr;', '→').replace(/\s+/g, ' ').trim();
const within = (html, pattern) => { const match = pattern.exec(html); assert.ok(match, 'Missing ' + pattern); return match[1] ?? match[0]; };
const source = (file) => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const image = (id) => `<img src="/${id}" alt="${escape(PORTFOLIO_MEDIA[id].alt)}" width="1" height="1">`;
const localURL = (value, prefix) => /^(?:https:\/\/|mailto:)/.test(value) ? value : value.startsWith('./assets/') ? prefix + value.slice(2) : value;

const projects = PORTFOLIO_CONTENT.projects.entries;
const home = renderDaybreakHome({content: PORTFOLIO_CONTENT, image, escape, assetRoute: '/assets/daybreak/'});
const header = daybreakHeader();
const dive = diveRenderer({escape, localURL, media: PORTFOLIO_MEDIA, content: PORTFOLIO_CONTENT});
const classic = dive.nav('./', true) + dive.home;
const cases = projects.map((_, index) => dive.project(index));
// Every page of the reading site a visitor can see, as text.
const readingPages = {home: header + home.main + home.contact, classic, privacy: privacyPage(), 'not found': notFoundPage(),
  ...Object.fromEntries(projects.map((entry, index) => [entry.id, cases[index]]))};
const numberWords = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

test('the reading home says who this is in the words IDENTITY holds', () => {
  const hero = within(home.main, /<div class="shore-copy">([\s\S]*?<div class="shore-actions">[\s\S]*?<\/div>)/);
  assert.equal(text(within(hero, /^<p>([\s\S]*?)<\/p>/)), IDENTITY.roleLine);
  assert.equal(text(within(hero, /<span class="daybreak-chromatic-face">([\s\S]*?)<\/span>/)), IDENTITY.headline);
  assert.equal(text(within(hero, /<p class="shore-lede">([\s\S]*?)<\/p>/)), IDENTITY.lede);
  assert.ok(hero.indexOf('shore-lede') > hero.indexOf('</h1>'), 'The role line must stay the first paragraph of the hero');
  assert.deepEqual([...hero.matchAll(/<a class="daybreak-action[^>]*>([\s\S]*?)<\/a>/g)].map(match => text(match[1])), [IDENTITY.actions.dive, IDENTITY.actions.projects]);
  assert.deepEqual([...within(home.main, /<section id="about"[\s\S]*?<\/section>/).matchAll(/<p>([\s\S]*?)<\/p>/g)].map(match => text(match[1])), IDENTITY.about);
  assert.equal(text(within(home.main, /<h2 id="daybreak-experience">[\s\S]*?<p>([\s\S]*?)<\/p>/)), IDENTITY.experienceStrap);
  assert.equal(PORTFOLIO_CONTENT.experience.subtitle, IDENTITY.experienceStrap);
  assert.equal(text(within(home.contact, /<div class="daybreak-contact-summary"><h2>Contact<\/h2><p>([\s\S]*?)<\/p>/)), IDENTITY.contactLine);
  assert.equal(text(within(home.contact, /<p id="faq-ai-privacy">([\s\S]*?)<\/p>/)), FAQ.intro);
  assert.deepEqual([...home.contact.matchAll(/<summary[^>]*>([\s\S]*?)<\/summary>/g)].map(match => text(match[1])), FAQ.seeds.map(seed => seed.question));
});

test('one name per place in the navigation', () => {
  const labels = (html) => [...html.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)].map(match => text(match[1]));
  const reading = labels(within(header, /<nav aria-label="Portfolio">([\s\S]*?)<\/nav>/));
  assert.deepEqual(reading, [...IDENTITY.nav.reading.map(([, label]) => label), IDENTITY.nav.bookshelf]);
  assert.deepEqual(reading, ['About', 'Projects', 'Experience', 'Contact', 'Bookshelf']);
  assert.deepEqual(IDENTITY.nav.ocean, ['About', 'Experience', 'Projects', 'Résumé', 'Contact']);
  for (const [id] of IDENTITY.nav.reading) assert.ok((home.main + home.contact).includes(`id="${id}"`), 'The header links to a missing section: ' + id);
  assert.ok(header.includes(`aria-label="${IDENTITY.actions.nightSky}"`), 'The theme switch is named ' + IDENTITY.actions.nightSky);
  for (const [page, html] of Object.entries(readingPages)) {
    for (const label of labels(html)) assert.notEqual(label, 'Work', `"Work" is not a destination; it is "Projects" (${page})`);
  }
  // Every link to the ocean says the same thing, and so does every link back to the reading site.
  for (const [page, html] of Object.entries(readingPages)) {
    for (const match of html.matchAll(/<a\b[^>]*href="(?:\.\/|\/)?ocean\.html[^"]*"[^>]*>([\s\S]*?)<\/a>/g)) assert.equal(text(match[1]), IDENTITY.actions.dive, page);
  }
  assert.deepEqual(labels(within(notFoundPage(), /<main[^>]*>([\s\S]*?)<\/main>/)), [IDENTITY.actions.dive, IDENTITY.actions.read]);
});

test('every project is named and described once, in the order the content lists it', () => {
  const cards = [...home.main.matchAll(/<li id="file-([^"]+)"[\s\S]*?<strong>([\s\S]*?)<\/strong><span class="dv-find-line">([\s\S]*?)<\/span>(?:<span class="dv-find-proof">([\s\S]*?)<\/span>)?/g)]
    .map(([, id, title, line, proof]) => ({id, title: text(title), line: text(line), proof: proof && text(proof)}));
  assert.deepEqual(cards, projects.map(({id, title, line, proof}) => ({id, title, line, proof})));
  for (const [index, entry] of projects.entries()) {
    assert.ok(entry.line && entry.line.split(/\s+/).length <= 12, entry.id + ' needs a one-line label');
    assert.ok(entry.product && entry.contribution, entry.id + ' needs its two opening paragraphs');
    const page = cases[index];
    assert.equal(text(within(page, /<h1>([\s\S]*?)<\/h1>/)), entry.title);
    assert.equal(text(within(page, /<h1>[\s\S]*?<\/h1><p>([\s\S]*?)<\/p>/)), entry.line);
    assert.equal(text(within(page, /<h2>The product<\/h2><p>([\s\S]*?)<\/p>/)), entry.product);
    assert.equal(text(within(page, /<h2 id="story-role">My contribution<\/h2><p id="story-outcome">([\s\S]*?)<\/p>/)), entry.contribution);
    if (entry.outcome) assert.equal(text(within(page, /<h2>Outcome<\/h2><p class="case-outcome">([\s\S]*?)<\/p>/)), entry.outcome);
    assert.deepEqual([...within(page, /<ul class="case-facts"[^>]*>([\s\S]*?)<\/ul>/).matchAll(/<li>([\s\S]*?)<\/li>/g)].map(match => text(match[1])), entry.facts);
    // The classic page lists the same projects under the same names.
    assert.ok(classic.includes(`href="./projects/${entry.id}/index.html"`) && text(classic).includes(entry.title), 'Classic page lost ' + entry.id);
  }
  assert.deepEqual([...classic.matchAll(/class="dv-evidence-link"[^>]*href="\.\/projects\/([^/]+)\//g)].map(match => match[1]), projects.filter(entry => entry.evidence).map(entry => entry.id));
});

// "Six builds" was true once. A count written as a word has to be the count.
const projectCount = (where, value) => {
  const count = numberWords[projects.length];
  assert.ok(count, 'Add the word for ' + projects.length);
  for (const match of value.matchAll(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten) (?:projects|builds)\b/gi)) {
    assert.equal(match[1].toLowerCase(), count, `${where}: "${match[0]}"`);
  }
};
test('a project count written as a word is the number of projects', () => {
  for (const [page, html] of Object.entries(readingPages)) projectCount(page, text(html));
  projectCount('portfolio-content.js', JSON.stringify(PORTFOLIO_CONTENT));
});

test('retired words stay retired on every reading page', () => {
  for (const [page, html] of Object.entries(readingPages)) {
    const words = text(html);
    assert.ok(!/forward deployed/i.test(words), `"Forward deployed AI" is no longer the role line (${page})`);
    assert.ok(!/Daybreak portfolio/.test(words), `Visitors are never shown "Daybreak portfolio" (${page})`);
    assert.ok(!/I’m looking for [^.]* roles/.test(words), `The contact line does not ask for roles (${page})`);
    assert.ok(!/certified diver|learned to dive/i.test(words), `One diving phrase: "${IDENTITY.diving}" (${page})`);
    assert.ok(!/\| Anshul Ramprasad/.test(html), `Titles are joined with " · " (${page})`);
  }
  assert.equal(within(privacyPage(), /<title>([\s\S]*?)<\/title>/), IDENTITY.titles.privacy);
  assert.equal(within(notFoundPage(), /<title>([\s\S]*?)<\/title>/), IDENTITY.titles.notFound);
  assert.equal(within(daybreakUtilityPage({title: 'Privacy', content: ''}), /<title>([\s\S]*?)<\/title>/), IDENTITY.titles.privacy);
  assert.ok(text(classic).includes(IDENTITY.roleLine) && text(classic).includes(IDENTITY.contactLine.split('? ')[1]));
  const overview = PORTFOLIO_CONTENT.about.entries[0];
  assert.ok(overview.body.some(line => line.includes(IDENTITY.diving)), 'The archive\'s About uses the one diving phrase');
  assert.ok(!/forward deployed/i.test(JSON.stringify(PORTFOLIO_CONTENT)));
  assert.equal(PORTFOLIO_CONTENT.resume.title, 'Résumé');
  for (const value of [IDENTITY.lede, IDENTITY.description, IDENTITY.about[0], FAQ.seeds[0].answer]) {
    assert.ok(value.includes('350+ registered users at CelcomDigi'), 'The proof is the same figure wherever it is stated');
  }
});

// The ocean's page is edited by another lane of the same change. These are the words it has to end up with, so this
// test is expected to fail on a branch that does not have that lane yet and to pass once they are merged.
test('the ocean page says who this is in the same words', () => {
  const page = source('ocean-refined/index.html');
  assert.equal(text(within(page, /<div class="wordmark">[\s\S]*?<span>([\s\S]*?)<\/span>/)), IDENTITY.roleLine);
  assert.deepEqual([...within(page, /<nav class="surface-nav"[^>]*>([\s\S]*?)<\/nav>/).matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)].map(match => text(match[1])), IDENTITY.nav.ocean);
  assert.equal(text(within(page, /<div class="surface-copy">[\s\S]*?<h1[^>]*>([\s\S]*?)<\/h1>/)), IDENTITY.headline);
  assert.equal(text(within(page, /<p class="lede">([\s\S]*?)<\/p>/)), IDENTITY.lede + IDENTITY.oceanLedeDetail);
  assert.equal(within(page, /<title>([\s\S]*?)<\/title>/), IDENTITY.titles.ocean);
  assert.ok(!/Read the Work|Read without diving|Explore my work/.test(page), `Every link to the reading site says "${IDENTITY.actions.read}"`);
  for (const file of ['ocean-refined/index.html', 'ocean-refined/site-cards.js', 'ocean-refined/guided-script.js', 'ocean-refined/hud-calm.js']) projectCount(file, source(file));
});
