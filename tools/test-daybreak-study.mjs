import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const output = path.resolve('dist');
const scratch = path.resolve(process.env.DAYBREAK_CAPTURES || '.ci-reports/daybreak-study');
await fs.mkdir(scratch, { recursive: true });
const routes = '/design-lab/daybreak-study/';
const variants = ['stillwater', 'shoreline', 'blue-hour'];
const cases = ['rae', 'reengage', 'wattmana', 'sage', 'openclaw', 'ocean-world'];
const mime = { '.html': 'text/html', '.css': 'text/css', '.mjs': 'application/javascript', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png', '.pdf': 'application/pdf' };
const server = http.createServer(async (req, res) => {
  let file = path.resolve(output, '.' + new URL(req.url, 'http://local').pathname);
  if (file !== output && !file.startsWith(output + path.sep)) return res.writeHead(403).end();
  try {
    if ((await fs.stat(file)).isDirectory()) file = path.join(file, 'index.html');
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' }).end(await fs.readFile(file));
  } catch { res.writeHead(404).end(); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({
  ...(process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {}),
  chromiumSandbox: true,
});
const start = (p, slug = '') => p.goto(base + routes + slug);
const noOverflow = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const goWide = async (p) => {
  await p.locator('img').evaluateAll((imgs) => { for (const img of imgs) img.loading = 'eager'; });
  await p.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth));
  await p.evaluate(async () => {
    await Promise.all([...document.images].map((i) => i.decode()));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
};

try {
  let journeys = 0;
  for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    const ctx = await browser.newContext({ viewport: { width, height: width < 660 ? 844 : 900 }, reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    const pageErrors = [];
    p.on('pageerror', (err) => pageErrors.push(String(err)));
    const pageRequests = [];
    p.on('request', (req) => pageRequests.push(req.url()));
    for (const [i, slug] of variants.entries()) {
      assert.equal((await start(p)).status(), 200);
      assert.ok(await noOverflow(p), 'Chooser overflow at ' + width);
      await p.locator('.choices a').nth(i).click();
      await p.waitForURL('**/' + slug + '/');
      await p.evaluate(() => document.fonts.ready);
      assert.ok(await noOverflow(p), slug + ' overflow at ' + width);
      assert.equal(await p.locator('h1').count(), 1);
      assert.equal(await p.locator('.timeline article').count(), 3);
      assert.equal(await p.locator('.wattmana figure img').count(), 2);
      assert.deepEqual(await p.locator('.wattmana figure img').evaluateAll((images) => images.map((img) => new URL(img.src).pathname)), [
        '/assets/portfolio/wattmana-home.png', '/assets/portfolio/wattmana-my-use.png',
      ]);
      assert.equal(await p.locator('canvas').isVisible(), false);
      assert.equal(await p.locator('#contact h2').filter({ hasText: 'Get in touch' }).count(), 0);
      assert.ok(await p.locator('#contact .email-link').getAttribute('href').then((href) => href.startsWith('mailto:')));
      if (width === 1440 || width === 390) {
        await goWide(p);
        await p.screenshot({ path: path.join(scratch, `${slug}-${width}.png`) });
        await p.screenshot({ path: path.join(scratch, `${slug}-${width}-full.png`), fullPage: true });
      }
      await p.locator('#file-rae .case-link').click();
      await p.waitForURL('**/' + slug + '/rae/');
      assert.equal(await p.locator('h1').textContent(), 'Rae');
      assert.ok(await p.getByRole('heading', { name: 'What changed' }).isVisible());
      await p.getByRole('link', { name: '← Back to selected work', exact: true }).first().click();
      await p.waitForURL('**/' + slug + '/#file-rae');
      journeys++;
      if ([320, 390, 1440].includes(width)) {
        for (const id of cases) {
          assert.equal((await start(p, slug + '/' + id + '/')).status(), 200);
          assert.equal(await p.locator('h1').count(), 1);
          assert.ok(await noOverflow(p), `${slug}/${id} overflow at ${width}`);
        }
      }
    }
    assert.deepEqual(pageErrors, []);
    assert.ok(pageRequests.every((url) => url.startsWith(base)), 'Review pages must not load third-party resources');
    assert.ok(!pageRequests.some((url) => /\/ocean\.html|posthog|three\.|\.glb/.test(url)), 'No ocean engine or analytics on review pages');
    await ctx.close();
  }

  for (const slug of variants) {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 850 }, reducedMotion: 'no-preference' });
    const p = await ctx.newPage();
    await start(p, slug + '/');
    await p.keyboard.press('Tab');
    assert.equal(await p.locator(':focus').textContent(), 'Skip to content');
    await p.keyboard.press('Enter');
    assert.equal(await p.evaluate(() => document.activeElement.id), 'main');
    await p.locator('canvas').waitFor({ state: 'visible' });
    const fingerprint = () => p.locator('canvas').evaluate((el) => {
      const y = el.height - 60;
      const { data } = el.getContext('2d').getImageData(el.width / 3, y, 25, 5);
      return [...data].join(',');
    });
    const first = await fingerprint();
    await p.waitForTimeout(550);
    assert.notEqual(await fingerprint(), first, slug + ' waves did not move');
    const pause = p.getByRole('button', { name: 'Pause water' });
    await pause.focus();
    await p.keyboard.press('Enter');
    assert.equal(await p.getByRole('button', { name: 'Resume water' }).getAttribute('aria-pressed'), 'true');
    const frozen = await fingerprint();
    await p.waitForTimeout(230);
    assert.equal(await fingerprint(), frozen, 'Pause should hold frame');
    await p.getByRole('button', { name: 'Resume water' }).click();
    const resumed = await fingerprint();
    await p.waitForTimeout(400);
    assert.notEqual(await fingerprint(), resumed, 'Resuming should animate');
    await p.locator('#contact').scrollIntoViewIfNeeded();
    await p.waitForTimeout(150);
    const offscreen = await fingerprint();
    await p.waitForTimeout(240);
    assert.equal(await fingerprint(), offscreen, 'Offscreen animation must stop');
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await p.locator('canvas').waitFor({ state: 'hidden' });
    await p.locator('[data-water-control]').waitFor({ state: 'hidden' });
    await ctx.close();
    const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    const noScript = await fallback.newPage();
    await start(noScript, slug + '/');
    assert.equal(await noScript.locator('canvas').isVisible(), false);
    assert.ok(await noScript.locator('.hero img').evaluate((el) => el.complete && el.naturalWidth > 0));
    assert.equal(await noScript.locator('[data-water-control]').isVisible(), false);
    await noScript.locator('#file-wattmana .case-link').click();
    assert.equal(await noScript.locator('h1').textContent(), 'WattMana');
    await fallback.close();
  }

  const home = await (await fetch(base + '/design-lab/daybreak/')).text();
  assert.match(home, /Between dives,/);
  console.log(`Daybreak: ${journeys} chooser-to-case journeys, ${3 * 3 * cases.length} case views, 6 widths; keyboard, motion at the pixel level, offscreen pause, live reduced-motion and no-JS verified.`);
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

