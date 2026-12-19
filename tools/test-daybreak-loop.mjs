import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { launchBrowser } from './browser.mjs';

const root = path.resolve('dist');
const types = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};
const server = http.createServer(async (req, res) => {
  let file = path.resolve(root, '.' + new URL(req.url, 'http://local').pathname);
  if (!file.startsWith(root + path.sep) && file !== root) return res.writeHead(403).end();
  try {
    if ((await fs.stat(file)).isDirectory()) file = path.join(file, 'index.html');
    const data = await fs.readFile(file);
    const headers = { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' };
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
    if (range && path.extname(file).match(/\.(mp4|webm)$/)) {
      const start = Number(range[1]), end = range[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
      if (start > end) return res.writeHead(416, { 'Content-Range': 'bytes */' + data.length }).end();
      res.writeHead(206, {
        ...headers, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${data.length}`,
        'Content-Length': end - start + 1,
      }).end(data.subarray(start, end + 1));
    } else {
      res.writeHead(200, headers).end(data);
    }
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const entry = base + '/design-lab/daybreak/';
let browser;
try {
  browser = await launchBrowser();
  for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: 'reduce' });
    assert.equal((await page.goto(entry)).status(), 200);
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator('main h1').count(), 1);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `overflow at ${width}px`);
    assert.equal(await page.locator('meta[name=robots]').getAttribute('content'), 'noindex,nofollow');
    assert.equal(await page.locator('.dive-link').getAttribute('href'), '/ocean.html');
    assert.equal(await page.locator('[data-camera-motion]').count(), 0);
    assert.equal(await page.locator('.daybreak-descent').isVisible(), true);
    const links = await page.locator('#work .project a').evaluateAll((nodes) => nodes.map((node) => node.href));
    assert.equal(links.length, 6);
    assert.ok(links.every((link) => link.startsWith(entry)));
    const nightSwitch = page.getByRole('switch', { name: 'Night sky' });
    await nightSwitch.click();
    await page.waitForFunction(() => document.body.dataset.daybreakSky === 'night');
    assert.equal(await nightSwitch.getAttribute('aria-checked'), 'true');
    assert.equal(await page.locator('video source').count(), 0, 'reduced motion should never fetch a clip');
    assert.equal(await page.getByRole('button', { name: 'Pause ocean motion' }).count(), 0);
    if (width === 390) {
      for (const link of links) {
        assert.equal((await page.goto(link)).status(), 200);
        await page.locator('main .back').first().click();
        assert.ok(page.url().startsWith(entry + '#file-'));
      }
    }
    await page.close();
  }

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
  await context.route('**/*', (route) =>
    route.request().url().startsWith(base + '/') ? route.continue() : route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(entry);
  const mode = page.getByRole('switch', { name: 'Night sky' });
  const pause = page.getByRole('button', { name: 'Pause ocean motion' });
  const dawn = '[data-scene=dawn] video';
  const night = '[data-scene=night] video';

  const shotFolder = process.env.DAYBREAK_CAMERA_SHOTS;
  if (shotFolder) await fs.mkdir(shotFolder, { recursive: true });
  async function cameraCheck(page, label) {
    const read = async () => page.locator('.daybreak-camera').evaluate((stage) => {
      const value = (property) => parseFloat(stage.style.getPropertyValue(property));
      return {
        lift: value('--camera-lift'), shallowLift: value('--camera-shallow-lift'),
        depthLift: value('--camera-deep-lift'), seam: value('--camera-seam'),
        mask: stage.style.getPropertyValue('--camera-mask'),
        curve: stage.querySelector('[data-daybreak-edge]').getAttribute('d'),
        zenith: stage.querySelector('.daybreak-camera-air').getBoundingClientRect().top,
        top: stage.getBoundingClientRect().top,
      };
    });
    const move = async (progress) => {
      await page.evaluate((fraction) => {
        const section = document.querySelector('[data-daybreak-waterline]');
        const stage = section.querySelector('.daybreak-camera');
        const first = scrollY + section.getBoundingClientRect().top;
        scrollTo({ top: first + fraction * (section.offsetHeight - stage.offsetHeight), behavior: 'instant' });
      }, progress);
      await page.waitForFunction((target) => {
        const stage = document.querySelector('.daybreak-camera');
        return Math.abs(Number(stage.dataset.cameraProgress) - target) < .01;
      }, progress);
    };
    const shot = async (name) => {
      if (shotFolder) await page.screenshot({ path: path.join(shotFolder, label + '-' + name + '.png') });
    };
    await move(0);
    await shot('surface');
    const surface = await read();
    await move(.53);
    const crossing = await read();
    assert.ok(crossing.lift < -110 && crossing.zenith < surface.zenith - 100, label + ': horizon and camera move upward');
    assert.ok(Math.abs(crossing.top) < 2, label + ': view stays pinned while the page scrolls');
    assert.ok(crossing.shallowLift < crossing.depthLift * 2, label + ': near and far layers move at different rates');
    assert.ok(crossing.seam > .5 && crossing.curve?.startsWith('M '), label + ': waterline visibly crosses the frame');
    await shot('crossing');
    await move(.84);
    const deep = await read();
    assert.ok(deep.lift < crossing.lift && deep.curve !== crossing.curve, label + ': going deeper raises the waterline');
    await shot('submerged');
    await move(.53);
    assert.deepEqual(await read(), crossing, label + ': scrolling back restores the same perspective and refraction');
    await move(0);
    assert.equal((await read()).mask, surface.mask, label + ': scrolling up recovers the surface');
  }
  async function wrapsTwice(selector) {
    await page.waitForFunction((s) => {
      const video = document.querySelector(s);
      return video && video.currentTime > .15 && !video.paused;
    }, selector);
    const wraps = await page.locator(selector).evaluate((video) => new Promise((resolve, reject) => {
      let previous = -1, count = 0;
      let handle;
      const timer = setTimeout(() => {
        video.cancelVideoFrameCallback(handle);
        reject(new Error(`Only ${count} natural wraps (dur=${video.duration})`));
      }, 3 * video.duration * 1000 + 4000);
      const sample = (_, frame) => {
        if (frame.mediaTime < previous - .5) count++;
        previous = frame.mediaTime;
        if (count === 2) {
          clearTimeout(timer);
          resolve(count);
        } else {
          handle = video.requestVideoFrameCallback(sample);
        }
      };
      handle = video.requestVideoFrameCallback(sample);
    }));
    assert.equal(wraps, 2);
    assert.equal(await page.locator(selector).evaluate((v) => v.loop && !v.ended), true);
  }
  assert.equal(await page.locator(night).count(), 0, 'night should lazy-load');
  await wrapsTwice(dawn);
  assert.equal(await page.locator('[data-sighting="passing"]').count(), 0, 'ordinary Day stays quiet through two video wraps');
  await cameraCheck(page, 'desktop');
  await pause.click();
  assert.equal(await pause.getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator(dawn).evaluate((video) => video.paused), true);
  await pause.click();
  await page.waitForFunction((s) => !document.querySelector(s).paused, dawn);
  await page.evaluate(() => document.querySelector('#experience').scrollIntoView());
  await page.waitForFunction((s) => document.querySelector(s).paused, dawn);
  const frozen = await page.locator(dawn).evaluate((video) => video.currentTime);
  await page.waitForTimeout(240);
  assert.equal(await page.locator(dawn).evaluate((video) => video.currentTime), frozen);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForFunction((s) => !document.querySelector(s).paused, dawn);

  await mode.click();
  await page.waitForFunction(() => document.body.dataset.daybreakSky === 'night');
  assert.equal(await mode.getAttribute('aria-checked'), 'true');
  await wrapsTwice(night);
  assert.equal(await page.locator(dawn).evaluate((v) => v.paused), true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction((s) => document.querySelector(s).paused, night);
  assert.equal(await page.locator(night).isVisible(), false);
  assert.equal(await pause.count(), 0);
  assert.deepEqual(errors, []);
  await context.close();

  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'no-preference' });
  await phone.goto(entry);
  await phone.waitForFunction(() => document.querySelector('.daybreak-camera').dataset.cameraProgress === '0.000');
  await cameraCheck(phone, 'phone');
  await phone.close();

  const sightingPreview = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
  await sightingPreview.goto(entry + '?sighting=preview');
  await sightingPreview.waitForSelector('[data-sighting="passing"]', { state: 'attached', timeout: 8000 });
  assert.ok(await sightingPreview.locator('[data-daybreak-fish]').evaluateAll((marks) =>
    marks.filter((mark) => mark.getAnimations().length).length >= 2));
  await sightingPreview.emulateMedia({ reducedMotion: 'reduce' });
  await sightingPreview.waitForFunction(() => !document.querySelector('[data-daybreak-waterline]').hasAttribute('data-camera-motion'));
  assert.equal(await sightingPreview.locator('.daybreak-descent').isVisible(), true);
  assert.equal(await sightingPreview.locator('body').getAttribute('data-daybreak-ambient-on'), null);
  await sightingPreview.close();

  const noJs = await browser.newPage({ javaScriptEnabled: false });
  await noJs.goto(entry);
  assert.equal(await noJs.locator('#work .project').count(), 6);
  assert.equal(await noJs.locator('video source').count(), 0);
  assert.equal(await noJs.locator('.daybreak-descent').isVisible(), true);
  assert.equal(await noJs.getByRole('heading', { name: 'Projects' }).isVisible(), true);
  const oceanLoad = noJs.waitForResponse((response) =>
    response.request().isNavigationRequest() && response.url() === base + '/ocean.html');
  await noJs.locator('.dive-link').click();
  assert.equal((await oceanLoad).status(), 200, 'Dive in reaches the playable route on the same deployment');
  await noJs.waitForURL(base + '/ocean.html');
  console.log('Daybreak: quiet Day, rare sighting preview, two natural wraps per sky, reversible desktop/phone camera, six widths and cases, pause/offscreen, reduced motion and no JS passed');
} finally {
  await browser?.close();
  server.close();
}
