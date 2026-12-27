// Smoke test of the built site: every page loads without a script error and every way into the portfolio opens it.
// It needs no GPU; the reading content never waits on the 3D scene.
//   npm run smoke                      checks dist/ (run `npm run build` first) on a local server
//   npm run smoke -- <url>             checks a deployment, e.g. production after `vercel deploy`
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {launchBrowser} from './browser.mjs';
import {PORTFOLIO_CONTENT} from '../ocean-refined/portfolio-content.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dist = path.join(root, 'dist');
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.webm': 'video/webm', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.pdf': 'application/pdf', '.xml': 'application/xml', '.txt': 'text/plain'};

function serve() {
  const server = http.createServer(async (request, response) => {
    let file = path.join(dist, decodeURIComponent(new URL(request.url, 'http://local').pathname));
    if (!file.startsWith(dist)) { response.writeHead(403).end(); return; }
    try { if ((await fs.stat(file)).isDirectory()) file = path.join(file, 'index.html'); response.writeHead(200, {'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream'}); response.end(await fs.readFile(file)); }
    catch { response.writeHead(404).end(); }
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const server = process.argv[2] ? null : await serve();
const base = process.argv[2] ? new URL(process.argv[2]).href : `http://127.0.0.1:${server.address().port}/`;
const browser = await launchBrowser();
const failures = [];
const check = async (name, fn) => { try { await fn(); console.log(`ok   ${name}`); } catch (error) { failures.push(name); console.log(`FAIL ${name}\n     ${error.message.split('\n').slice(0, 4).join('\n     ')}`); } finally { for (const context of browser.contexts()) await context.close(); } };

// Script errors and missing same-origin files on any page fail the check that loaded it.
async function open(url, viewport = {width: 1440, height: 900}, options = {}) {
  const page = await browser.newPage({viewport, ...options}), problems = [];
  page.on('pageerror', error => problems.push(`script error: ${error.message}`));
  page.on('response', response => { const target = new URL(response.url()); if (target.origin === new URL(base).origin && response.status() >= 400) problems.push(`${response.status()} ${target.pathname}`); });
  await page.goto(new URL(url, base).href, {waitUntil: 'load', timeout: 60000});
  return {page, problems};
}

try {
  await check('ocean page loads and every way into the portfolio opens it', async () => {
    const {page, problems} = await open('./ocean.html');
    await page.waitForFunction(() => window.oceanArchive && window.oceanLandmarks, null, {timeout: 20000})
      .catch(() => { throw Error(`portfolio modules never loaded (oceanArchive/oceanLandmarks missing)${problems.length ? '; ' + problems.join('; ') : ''}`); });
    const dialog = page.locator('#landmark-dialog');
    assert.deepEqual(await page.locator('.surface-nav a').allTextContents(), ['About', 'Projects', 'Experience', 'Contact'], 'the surface bar and the reading pages list the same sections');
    for (const [name, section, entry] of [['About', 'about', 'overview'], ['Projects', 'projects', 'all'], ['Experience', 'experience'], ['Contact', 'about', 'contact']]) {
      await page.locator('.surface-nav a', {hasText: name}).click();
      await dialog.and(page.locator('[open]')).waitFor({timeout: 5000}).catch(() => { throw Error(`surface nav "${name}" did not open the portfolio`); });
      assert.equal(await page.evaluate(() => window.oceanArchive.current?.section), section, `"${name}" opened the wrong section`);
      if (entry) assert.equal(await page.evaluate(() => window.oceanArchive.current?.entry), entry, `"${name}" opened the wrong page`);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('#landmark-dialog').open, null, {timeout: 5000});
    }
    await page.evaluate(() => window.oceanArchive.open('projects', 'rae'));
    assert.equal(await page.evaluate(() => window.oceanArchive.current?.entry), 'rae', 'a project link did not open its entry');
    const gallery = dialog.locator('.arc-carousel-track[data-coverflow]');
    await gallery.waitFor();
    const count = await gallery.locator('.arc-slide').count();
    assert.ok(count > 1);
    await gallery.press('ArrowLeft');
    await page.waitForFunction(n => document.querySelector('.arc-carousel-count')?.textContent === `${n} / ${n}`, count);
    await gallery.press('ArrowRight');
    await page.waitForFunction(n => document.querySelector('.arc-carousel-count')?.textContent === `1 / ${n}`, count);
    const face=gallery.locator('[data-coverflow-current="true"] .media-full');
    await face.click();
    await dialog.locator('.arc-lightbox[open]').waitFor();
    assert.ok(await dialog.getByRole('link',{name:'Open original in a new tab'}).getAttribute('href'));
    await page.keyboard.press('Escape');
    await dialog.locator('.arc-lightbox[open]').waitFor({state:'hidden'});
    assert.equal(await dialog.getAttribute('open'),'');
    await page.evaluate(() => window.oceanArchive.open('projects', 'sage'));
    assert.equal(await page.evaluate(() => window.oceanArchive.current?.entry), 'sage');
    await gallery.waitFor();
    assert.equal(await gallery.locator('.arc-slide[data-orientation="portrait"]').count(),8);
    assert.equal(await gallery.getAttribute('data-coverflow-kind'),'portrait');
    assert.equal(await gallery.locator('.arc-slide figcaption').filter({hasText:'Live demo · sample data'}).count(),8);
    await gallery.press('ArrowLeft');
    await page.waitForFunction(() => document.querySelector('.arc-carousel-count')?.textContent === '8 / 8');
    await gallery.locator('[data-coverflow-current="true"] .media-full').click();
    await dialog.locator('.arc-lightbox[open]').waitFor();
    assert.match(await dialog.getByRole('link',{name:'Open original in a new tab'}).getAttribute('href'),/sage-onboarding-medications\.jpg$/);
    await page.keyboard.press('Escape');
    await dialog.locator('.arc-lightbox[open]').waitFor({state:'hidden'});

    assert.deepEqual(problems, []);
    await page.close();
  });

  await check('a deep link opens its section on arrival', async () => {
    const {page, problems} = await open('./#log');
    await page.locator('#landmark-dialog[open]').waitFor({timeout: 20000});
    assert.equal(await page.evaluate(() => window.oceanArchive.current?.section), 'experience');
    assert.deepEqual(problems, []);
    await page.close();
  });

  await check('the old dives link keeps its address and opens the dive log', async () => {
    const {page, problems} = await open('./?utm_source=legacy#dives', {width:390,height:844}, {reducedMotion:'reduce'});
    await page.locator('#landmark-dialog[open]').waitFor({timeout: 20000});
    assert.equal(await page.evaluate(() => window.oceanArchive.current?.section), 'dives');
    assert.equal(new URL(page.url()).search, '?utm_source=legacy');
    assert.equal(new URL(page.url()).hash, '#dives');
    assert.deepEqual(problems, []);
    await page.close();
  });

  await check('the reading entrance still leads to a free dive', async () => {
    const {page, problems} = await open('./', {width:390,height:844}, {reducedMotion:'reduce'});
    await page.getByRole('link',{name:'Dive the reef portfolio',exact:true}).click();
    await page.locator('#dive').click({timeout:35000});
    await page.waitForFunction(() => ['transition','diver'].includes(window.oceanControls?.getMode()) && window.oceanTour?.status === 'off',
      null, {timeout:25000});
    assert.deepEqual(problems, []);
    await page.close();
  });

  await check('a retired short-dive bookmark opens the regular guided dive', async () => {
    const {page, problems} = await open('./?utm_source=legacy#highlights', {width:390,height:844}, {reducedMotion:'reduce'});
    await page.waitForURL(/\/ocean\.html\?utm_source=legacy#tour$/);
    await page.waitForFunction(() => window.oceanTour?.plan().stops > 1, null, {timeout:20000});
    assert.deepEqual(await page.locator('.tour-stations button').allTextContents(), ['About','Experience','Projects','Résumé']);
    assert.equal(await page.getByRole('dialog',{name:/short dive/i}).count(), 0);
    assert.deepEqual(problems, []);
    await page.close();
  });

  const expectedProjects = PORTFOLIO_CONTENT.projects.entries.map(entry => new URL(`projects/${entry.id}/index.html`, base).href).sort();
  await check('reading page renders at desktop and phone widths', async () => {
    for (const javaScriptEnabled of [true, false]) {
      for (const viewport of [{width: 1440, height: 900}, {width: 390, height: 844}]) {
        const {page, problems} = await open('./', viewport, {javaScriptEnabled});
        assert.equal(await page.locator('h1').count(), 1, 'profile has no heading');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `profile scrolls sideways at ${viewport.width}px`);
        const projects = await page.locator('a[href*="projects/"]').evaluateAll(links => [...new Set(links.map(link => link.href).filter(href => /\/projects\/[^/]+\/(?:index\.html)?$/.test(href)).map(href => href.endsWith('/') ? href + 'index.html' : href))]);
        assert.deepEqual(projects.sort(), expectedProjects, 'profile must link every published project');
        assert.deepEqual(problems, []);
        await page.close();
      }
    }
  });

  await check('every project page renders', async () => {
    for (const javaScriptEnabled of [true, false]) {
      for (const url of expectedProjects) {
        const {page, problems} = await open(url, undefined, {javaScriptEnabled});
        assert.equal(await page.locator('h1').count(), 1, `${url} has no heading`);
        // Pictures below the fold load lazily: ask for every one now, so "not loaded yet" is not read as broken.
        await page.locator('img').evaluateAll(images => images.forEach(image => { image.loading = 'eager'; }));
        await page.waitForFunction(() => [...document.images].every(image => image.complete), null, {timeout: 20000});
        assert.deepEqual(await page.locator('img').evaluateAll(images => images.filter(image => !image.complete || !image.naturalWidth).map(image => image.src)), [], `${url} has broken images`);
        assert.deepEqual(problems, [], url);
        await page.close();
      }
    }
  });
} finally {
  await browser.close();
  server?.close();
}
console.log(failures.length ? `\n${failures.length} smoke check(s) failed against ${base}` : `\nAll smoke checks passed against ${base}`);
process.exitCode = failures.length ? 1 : 0;
