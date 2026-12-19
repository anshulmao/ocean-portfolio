import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
const root = path.resolve('dist'),
  captures = path.resolve(process.env.FOUR_CAPTURES || '.ci-reports/four-directions');
await fs.mkdir(captures, { recursive: true });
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
  '.pdf': 'application/pdf',
};
const server = http.createServer(async (req, res) => {
  let f = path.resolve(root, '.' + new URL(req.url, 'http://local').pathname);
  if (!f.startsWith(root + path.sep) && f !== root) return res.writeHead(403).end();
  try {
    if ((await fs.stat(f)).isDirectory()) f = path.join(f, 'index.html');
    res
      .writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
      .end(await fs.readFile(f));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({
  ...(process.env.PLAYWRIGHT_CHROMIUM_PATH
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }
    : {}),
  chromiumSandbox: true,
});
const dirs = ['directory', 'daybreak', 'pocket', 'pulse'],
  projects = ['rae', 'reengage', 'sage', 'wattmana', 'ocean-world', 'openclaw'];
const results = [];
try {
  for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    const context = await browser.newContext({
      viewport: { width, height: width < 700 ? 844 : 1000 },
      reducedMotion: 'reduce',
    });
    await context.route('**/*', (route) =>
      route.request().url().startsWith(base) ? route.continue() : route.abort(),
    );
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    for (const d of dirs) {
      assert.equal((await page.goto(base + '/design-lab/' + d + '/')).status(), 200);
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.locator('h1').count(), 1);
      assert.ok((await page.locator('h1').textContent()).length > 10);
      assert.equal(await page.locator('.project').count(), 6);
      const overflow = await page.evaluate(() => ({
        width: innerWidth,
        scroll: document.documentElement.scrollWidth,
        items: [...document.querySelectorAll('body *')]
          .filter(
            (e) =>
              e.getBoundingClientRect().right > innerWidth + 2 &&
              getComputedStyle(e).position !== 'absolute',
          )
          .slice(0, 8)
          .map((e) => ({
            tag: e.tagName,
            cls: e.className,
            text: e.textContent.slice(0, 70),
            parent: e.parentElement.textContent.slice(0, 100),
            w: e.getBoundingClientRect().width,
          })),
      }));
      if (overflow.scroll > width + 1) {
        await page.screenshot({ path: path.join(captures, `debug-${d}-${width}.png`), fullPage: true });
        console.log(
          await page.evaluate(() =>
            [...document.querySelectorAll('body *')]
              .filter((e) => e.scrollWidth > e.clientWidth + 4 && e.clientWidth > 0)
              .map((e) => ({
                tag: e.tagName,
                cls: e.className,
                text: e.textContent.slice(0, 90),
                client: e.clientWidth,
                scroll: e.scrollWidth,
              })),
          ),
        );
      }
      assert.ok(overflow.scroll <= width + 1, `${d} ${width} overflow ${JSON.stringify(overflow)}`);
      assert.equal(await page.locator('.motion-on').count(), 0);
      if (d === 'daybreak') {
        assert.equal(await page.locator('[data-motion]').count(), 0);
        assert.equal(await page.locator('.shore-film[src]').count(), 0);
        assert.equal(await page.locator('.shore .dive-link').getAttribute('href'), '/ocean.html');
        assert.deepEqual(await page.locator('main :is(#work, #experience, #about) h2').allTextContents(), [
          'Projects', 'Experience', 'About',
        ]);
      } else {
        assert.ok(await page.locator('[data-motion]').isDisabled());
      }
      const missing = await page
        .locator('img')
        .evaluateAll((imgs) =>
          imgs.filter((i) => i.loading !== 'lazy' && (!i.complete || !i.naturalWidth)).map((i) => i.src),
        );
      assert.deepEqual(missing, [], `${d} missing hero image`);
      if (width === 390 || width === 1440) {
        await page.locator('img').evaluateAll((imgs) => imgs.forEach((i) => (i.loading = 'eager')));
        await page.waitForFunction(() =>
          [...document.images].every((i) => i.complete && i.naturalWidth),
        );
        await page.screenshot({ path: path.join(captures, `${d}-${width}.png`) });
        await page.screenshot({ path: path.join(captures, `${d}-${width}-full.png`), fullPage: true });
      }
      // Start at comparison page, select the direction, then read Rae and return to that exact project.
      await page.goto(base + '/design-lab/');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await page.waitForFunction(
        () =>
          document.images.length === 4 &&
          [...document.images].every((i) => i.complete && i.naturalWidth),
      );

      await page
        .getByRole('link', { name: `Explore ${d[0].toUpperCase() + d.slice(1)}`, exact: true })
        .last()
        .click();
      if (d === 'directory') {
        if (width <= 760) {
          await page.getByRole('button', { name: 'Preview Rae', exact: true }).click();
        } else await page.locator('.project-rae .text-link').focus();
        assert.ok(await page.locator('[data-preview="rae"]').isVisible());
      }
      if (d === 'pocket') {
        const next = page.getByRole('button', { name: 'Next experiment' });
        await next.focus();
        for (const title of ['Sage', 'A world to explore', 'OpenClaw', 'WattMana']) {
          await page.keyboard.press('Enter');
          assert.equal(await page.locator('[data-card-link]').textContent(), 'Open ' + title);
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        }
      }
      if (d === 'pulse') {
        for (const [index, dots] of [175, 181, 46].entries()) {
          await page.locator('[data-index]').nth(index).click();
          assert.equal(await page.locator('[data-metric]:visible circle').count(), dots);
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        }
      }
      await page.locator('.project-rae .text-link').click();
      await page.waitForURL('**/' + d + '/rae/');
      assert.equal(await page.locator('h1').textContent(), 'Rae');
      assert.ok(await page.getByRole('heading', { name: /what changed/i }).isVisible());
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        `${d} ${width} case overflow`,
      );
      await page.getByRole('link', { name: '← Back to selected work', exact: true }).first().click();
      await page.waitForURL('**/' + d + '/#file-rae');
      if (width === 1440 || width === 390 || width === 320) {
        for (const p of projects) {
          await page.goto(`${base}/design-lab/${d}/${p}/`);
          assert.equal(await page.locator('h1').count(), 1);
          assert.ok(
            await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
            d + '/' + p + ' at ' + width,
          );
        }
      }
      results.push({
        direction: d,
        width,
        home: true,
        case: true,
        comparison: true,
        reducedMotion: true,
      });
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
  // Keyboard, normal motion, pause/resume, live reduced-motion, zero-JS reading.
  for (const d of dirs) {
    const c = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: 'no-preference',
    });
    await c.route('**/*', (route) =>
      route.request().url().startsWith(base + '/') ? route.continue() : route.abort(),
    );
    const p = await c.newPage();
    await p.goto(`${base}/design-lab/${d}/`);
    await p.keyboard.press('Tab');
    assert.equal(await p.locator(':focus').textContent(), 'Skip to content');
    await p.keyboard.press('Enter');
    assert.equal(await p.evaluate(() => document.activeElement.id), 'main');
    if (d === 'daybreak') {
      await p.evaluate(() => scrollTo(0, 0));
      const film = p.locator('[data-scene=dawn] .shore-film');
      assert.equal(await p.locator('[data-motion]').count(), 0);
      assert.equal(await film.evaluate((v) => v.controls || v.loop), false);
      await p.waitForFunction(() => document.querySelector('.shore-film').currentTime > 0.07);
      const sample = () => film.evaluate((v) => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 48;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(v, 0, 0, 48, 48);
        return ctx.getImageData(0, 27, 48, 21).data.join(',');
      });
      assert.ok(await film.evaluate((v) => v.duration > 2 && v.duration <= 5));
      const firstWater = await sample();
      await p.waitForTimeout(450);
      assert.notEqual(await sample(), firstWater, 'the actual water pixels move');
      await p.evaluate(() => document.querySelector('#experience').scrollIntoView());
      await p.waitForFunction(() => document.querySelector('.shore-film').paused);
      const pausedAt = await film.evaluate((v) => v.currentTime);
      await p.waitForTimeout(240);
      assert.equal(await film.evaluate((v) => v.currentTime), pausedAt, 'offscreen video is paused');
      await p.evaluate(() => scrollTo(0, 0));
      await p.waitForFunction(() => !document.querySelector('.shore-film').paused);
      const toggle = p.getByRole('switch', { name: 'Night sky' });
      assert.equal(await toggle.getAttribute('aria-checked'), 'false');
      assert.equal(await p.locator('[data-scene=night]').count(), 0, 'night is not fetched on initial load');
      await toggle.focus();
      await p.keyboard.press('Space');
      await p.waitForFunction(() => document.body.dataset.daybreakSky === 'night');
      const night = p.locator('[data-scene=night] video');
      await p.waitForFunction(() => document.querySelector('[data-scene=night] video').currentTime > .07);
      assert.equal(await toggle.getAttribute('aria-checked'), 'true');
      assert.ok(await film.evaluate((v) => v.paused));
      assert.ok(await night.evaluate((v) => v.duration > 2 && v.duration <= 5));
      const nightStart = await night.evaluate((v) => v.currentTime);
      await p.waitForTimeout(350);
      assert.ok(await night.evaluate((v) => v.currentTime) > nightStart, 'night water moves too');
      await p.screenshot({ path: path.join(captures, 'daybreak-night-1440.png') });
      await p.emulateMedia({ reducedMotion: 'reduce' });
      await p.waitForFunction(() => document.querySelector('[data-scene=night] video').paused);
      assert.equal(await night.isVisible(), false);
      await toggle.click();
      assert.equal(await toggle.getAttribute('aria-checked'), 'false', 'reduced motion retains the active sky control');
      assert.equal(await film.isVisible(), false);
      const chart = await p.locator('.dv-track').evaluate((node) => node.outerHTML.trim());
      const live = await c.newPage();
      await live.goto(base + '/profile.html');
      assert.equal(chart, await live.locator('.dv-track').evaluate((node) => node.outerHTML.trim()),
        'same live roles, links, dates, widths and axis labels');
      assert.equal(await p.locator('.reading-aurora').count(), 1);
      assert.equal(await p.locator('.reading-aurora').innerHTML(), await live.locator('.reading-aurora').innerHTML());
      await live.close();
      await p.locator('.shore .dive-link').click();
      await p.waitForURL('**/ocean.html');
      assert.equal(await p.locator('canvas#world').count(), 1);
    } else {
      await p.locator('[data-motion]').click();
      assert.ok(await p.locator('body').evaluate((e) => e.classList.contains('motion-off')));
      await p.locator('[data-motion]').click();
      assert.ok(await p.locator('body').evaluate((e) => e.classList.contains('motion-on')));
      await p.emulateMedia({ reducedMotion: 'reduce' });
      await p.waitForFunction(() => document.body.classList.contains('motion-off'));
      assert.ok(await p.locator('[data-motion]').isDisabled());
    }
    await c.close();
    const nj = await browser.newContext({
      viewport: { width: 390, height: 844 },
      javaScriptEnabled: false,
    });
    const n = await nj.newPage();
    await n.goto(`${base}/design-lab/${d}/`);
    assert.equal(await n.locator('.project').count(), 6);
    if (d === 'daybreak') {
      assert.equal(await n.locator('.shore-film[src]').count(), 0);
      assert.equal(await n.getByRole('switch').isVisible(), false);
      assert.equal(await n.locator('.shore-image').evaluate((img) => img.complete && img.naturalWidth > 0), true);
      await n.getByRole('link', { name: 'Experience', exact: true }).click();
      assert.equal(new URL(n.url()).hash, '#experience');
    }
    await n.locator('.project-sage .text-link').click();
    assert.equal(await n.locator('h1').textContent(), 'Sage');
    await nj.close();
  }
  // Every internal link/asset on all 29 pages resolves, anchors included. No analytics/3D is requested.
  const walk = async (dir) => {
    const out = [];
    for (const ent of await fs.readdir(dir, { withFileTypes: true })) {
      const f = path.join(dir, ent.name);
      if (ent.isDirectory()) out.push(...(await walk(f)));
      else if (f.endsWith('.html')) out.push(f);
    }
    return out;
  };
  const files = await walk(path.join(root, 'design-lab'));
  assert.equal(files.length, 29);
  for (const file of files) {
    const text = await fs.readFile(file, 'utf8');
    assert.match(text, /noindex,nofollow/);
    assert.doesNotMatch(text, /src="[^"\n]*(?:analytics|three|reef)\.js/);
    for (const [, u] of text.matchAll(/(?:src|href)="([^"\n]+)"/g)) {
      if (/^(https?:|mailto:|data:)/.test(u)) continue;
      const url = new URL(u, base + '/' + path.relative(root, file));
      let f = path.join(root, decodeURIComponent(url.pathname));
      if (url.pathname.endsWith('/')) f = path.join(f, 'index.html');
      await fs.access(f);
      if (url.hash) {
        assert.match(await fs.readFile(f, 'utf8'), new RegExp(`id=["']${url.hash.slice(1)}["']`));
      }
    }
  }
  await fs.writeFile(
    path.join(captures, 'results.json'),
    JSON.stringify(
      { results, routeCount: files.length, keyboard: true, noJavaScript: true, liveReducedMotion: true },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify({
      passed: results.length,
      routeCount: files.length,
      keyboard: true,
      noJavaScript: true,
    }),
  );
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
}
