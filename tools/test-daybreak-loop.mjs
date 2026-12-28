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
  '.pdf': 'application/pdf',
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
const entry = base + '/';
let browser;
try {
  browser = await launchBrowser();
  function assertPageStructure(page) {
    return page.evaluate(() => ({
      bar: (() => {
        const {left, right} = document.querySelector('.site-bar').getBoundingClientRect();
        const targets = [...document.querySelectorAll('.site-bar :is(a, button)')].filter((node) => node.offsetWidth);
        const nav = document.querySelector('.site-bar nav');
        const boxes = targets.map((node) => node.getBoundingClientRect());
        const fixed = targets.filter((node) => !nav.contains(node)).map((node) => node.getBoundingClientRect());
        return {
          labels: targets.filter((node) => node.closest('nav')).map((node) => node.textContent),
          offCentre: Math.abs(left - (document.documentElement.clientWidth - right)),
          contained: [nav.getBoundingClientRect(), ...fixed].every((box) => box.left >= left && box.right <= right),
          rows: new Set(boxes.map((box) => Math.round(box.top))).size,
          smallest: Math.min(...boxes.flatMap((box) => [box.width, box.height])),
        };
      })(),
      sections: [...document.querySelectorAll('.daybreak-reading > section')].map((section) => section.id),
      aboutPortrait: document.querySelector('#about .daybreak-portrait img')?.getAttribute('alt'),
      aboutCta: [...document.querySelectorAll('#about a')].some(link => !link.closest('p')),
      aboutCompany: document.querySelector('#about p a')?.getAttribute('href'),
      hasIntro: Boolean(document.querySelector('.daybreak-intro')),
      header: document.querySelector('header').textContent,
      barPaint: getComputedStyle(document.querySelector('.site-bar')).backgroundImage,
    }));
  }

  async function verifyContact(page, testDownload = false) {
    for (const [label, name, href] of [
      ['LinkedIn', 'anshulramprasad', 'https://www.linkedin.com/in/anshulramprasad/'],
      ['GitHub', 'anshulmao', 'https://github.com/anshulmao'],
      ['Email', 'anshulramprasad@gmail.com', 'mailto:anshulramprasad@gmail.com'],
    ]) {
      const link = page.getByRole('link', { name: label + ' ' + name, exact: true });
      assert.equal(await link.getAttribute('href'), href);
      assert.equal(await link.locator('svg[aria-hidden="true"]').count(), 1);
      assert.ok(await link.evaluate((node) => node.clientWidth + 1 >= node.scrollWidth), label + ' wraps within its row');
    }
    const resume = page.getByRole('link', { name: /Download résumé/ });
    assert.equal(await resume.getAttribute('href'), '/assets/portfolio/portfolio-resume.pdf');
    assert.equal(await resume.getAttribute('download'), 'Anshul_Ramprasad_Resume.pdf');
    if (testDownload) {
      const waiting = page.waitForEvent('download');
      await resume.click();
      const download = await waiting;
      assert.equal(download.suggestedFilename(), 'Anshul_Ramprasad_Resume.pdf');
      const file = await fs.readFile(await download.path());
      assert.ok(file.subarray(0, 5).equals(Buffer.from('%PDF-')));
      assert.deepEqual(file, await fs.readFile(path.join(root, 'assets/portfolio/portfolio-resume.pdf')));
      await page.evaluate(() => scrollTo(0, 0));
    }
  }

  // The mark in the bar follows the section on the page, and is absent while the page is still at the surface.
  async function verifySectionMark(page) {
    assert.equal(await page.locator('.site-bar [aria-current]').count(), 0);
    for (const id of ['about', 'projects', 'experience', 'contact']) {
      await page.locator(`.site-bar a[href="#${id}"]`).click();
      await page.waitForFunction((id) => document.querySelector('.site-bar [aria-current]')?.hash === '#' + id, id);
      await page.waitForFunction(() => {
        const link=document.querySelector('.site-bar [aria-current]').getBoundingClientRect();
        const bead=document.querySelector('.site-bar-bead').getBoundingClientRect();
        return Math.abs(link.left-bead.left)<=1 && Math.abs(link.width-bead.width)<=1;
      });
      const gap = await page.evaluate(() => {
        const link = document.querySelector('.site-bar [aria-current]').getBoundingClientRect();
        const bead = document.querySelector('.site-bar-bead').getBoundingClientRect();
        const bar = document.querySelector('.site-bar').getBoundingClientRect();
        const heading = document.querySelector(location.hash + ' h2').getBoundingClientRect();
        return {bead: Math.max(Math.abs(link.left - bead.left), Math.abs(link.width - bead.width)), heading: heading.top - bar.bottom};
      });
      assert.ok(gap.bead <= 1, `the mark misses ${id} by ${gap.bead}px`);
      assert.ok(gap.heading >= 0, `the bar covers the ${id} heading by ${-gap.heading}px`);
    }
    // Its own link keeps a focus ring that shows on the mark behind it.
    await page.locator('.site-bar [aria-current]').focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    const ring = await page.locator('.site-bar [aria-current]').evaluate((link) => {
      const {outlineStyle, outlineColor, color} = getComputedStyle(link);
      return {outlineStyle, outlineColor, color};
    });
    assert.deepEqual(ring, {outlineStyle: 'solid', outlineColor: ring.color, color: ring.color}, 'the focus ring is lost on the section being read');
    await page.evaluate(() => scrollTo({top: 0, behavior: 'instant'}));
    await page.waitForFunction(() => !document.querySelector('.site-bar [aria-current]'));
  }

  // On a window taller than a section, the mark still names the one asked for, the last one at the end of the page, and
  // the one above it on the way back.
  async function verifyTallWindow() {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, reducedMotion: 'reduce' });
    const marked = (id) => page.waitForFunction((id) => document.querySelector('.site-bar [aria-current]')?.hash === '#' + id, id, { timeout: 5000 })
      .catch(async () => assert.fail(`expected ${id} to be marked, found ${await page.evaluate(() => document.querySelector('.site-bar [aria-current]')?.hash)}`));
    await page.goto(base, { waitUntil: 'networkidle' });
    for (const id of ['about', 'projects', 'contact']) {
      await page.locator(`.site-bar a[href="#${id}"]`).click();
      await marked(id);
    }
    await page.evaluate(() => scrollBy({ top: -80, behavior: 'instant' }));
    await marked('experience');
    await page.close();
  }

  async function verifyFooter(page, home = true) {
    const row = page.locator(home ? '.daybreak-utilities' : '.daybreak-subpage-footer');
    const feedback = row.getByRole('button', {name:'Share feedback', exact:true});
    await feedback.waitFor({state:'visible'});
    assert.equal(await row.locator('button').count(), 1);
    assert.equal(await page.locator('footer [data-analytics-toggle]').count(), 0);
    if (home) {
      assert.equal(await row.locator('a').count(), 0);
      assert.equal(await page.locator('footer a[href="/classic.html"], footer a[href="#top"]').count(), 0);
      assert.deepEqual(await page.locator('.daybreak-privacy a').evaluateAll(links => links.map(link => link.getAttribute('href'))), ['/bookshelf/', '/privacy.html']);
    } else {
      assert.deepEqual(await row.locator('a').evaluateAll(links=>links.map(link=>link.getAttribute('href'))), ['/','/privacy.html']);
      assert.ok(await row.evaluate(el=>el.querySelector('button').getBoundingClientRect().bottom < el.querySelector('a').getBoundingClientRect().top),'feedback above secondary links');
    }
    assert.equal(await feedback.evaluate(node => getComputedStyle(node).borderRadius), '999px');
    await feedback.click();
    const dialog = page.locator('dialog.portfolio-feedback[open]');
    await dialog.waitFor({state:'visible'});
    assert.equal(await dialog.locator('a[href="/privacy.html"]').count(), 1);
    assert.equal(await dialog.getByRole('radio').count(), 5);
    assert.equal(await dialog.getByRole('button', {name:'Next', exact:true}).count(), 1);
    await dialog.getByRole('button', {name:'Close', exact:true}).click();
    await dialog.waitFor({state:'hidden'});
    assert.ok(await feedback.evaluate(node => document.activeElement === node));
  }

  function colourContrast(a, b) {
    const rgb = (color) => color.startsWith('#')
      ? [1, 3, 5].map((offset) => parseInt(color.slice(offset, offset + 2), 16))
      : color.match(/[\d.]+/g).slice(0, 3).map(Number);
    const light = (color) => rgb(color)
      .map((n) => n / 255)
      .map((c, i) => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4) * [.2126, .7152, .0722][i])
      .reduce((x, y) => x + y, 0);
    return (Math.max(light(a), light(b)) + .05) / (Math.min(light(a), light(b)) + .05);
  }

  function palette(page) {
    return page.evaluate(() => {
      const theme = getComputedStyle(document.body);
      const css = (query) => getComputedStyle(document.querySelector(query));
      return {
        sea: theme.getPropertyValue('--bg').trim(),
        panel: theme.getPropertyValue('--panel').trim(),
        ink: css('#about p').color,
        project: css('.dv-find-line').color,
        footer: css('.daybreak-contact-link').backgroundColor,
        label: css('.daybreak-contact-label > span').color,
      };
    });
  }
  for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: 'reduce' });
    assert.equal((await page.goto(entry)).status(), 200);
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator('main h1').count(), 1);
    assert.equal(await page.getByRole('heading', {level: 1, name: 'Between dives, I build AI products.'}).count(), 1);
    const mission = 'AI nerd and builder who wants to define the next generation of AI products. I aim to diffuse AI’s capabilities through exceptional experiences that create real value for customers and users around the world.';
    assert.equal(await page.locator('#about .about-mission').textContent(), mission);
    assert.equal(await page.locator('meta[name=description]').getAttribute('content'), mission);
    const placement = await page.evaluate(() => {
      const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
      const nav = rect('.site-bar'), hero = rect('#top'), heading = rect('#daybreak-title');
      const buttons = rect('.shore-actions'), scroll = rect('.shore-scroll');
      return {navBottom:nav.bottom, titleTop:heading.top, titleBottom:heading.bottom,
        buttonsTop:buttons.top, buttonsBottom:buttons.bottom, scrollTop:scroll.top,
        scrollBottom:scroll.bottom, heroBottom:hero.bottom};
    });
    assert.ok(placement.titleTop >= placement.navBottom - 1
      && placement.buttonsTop >= placement.titleBottom - 1 && placement.buttonsTop - placement.titleBottom <= 32
      && placement.scrollTop >= placement.buttonsBottom && placement.scrollBottom <= placement.heroBottom,
    `title, actions, and About link at ${width}px: ${JSON.stringify(placement)}`);
    assert.equal(await page.locator('#experience .daybreak-resume-download').count(), 0);
    assert.equal(await page.locator('#contact .daybreak-resume-download').count(), 1);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `overflow at ${width}px`);
    assert.equal(await page.locator('meta[name=robots][content*="noindex"]').count(), 0);
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), 'https://anshulramprasad-portfolio.vercel.app/');
    assert.equal(await page.locator('.dive-link').getAttribute('href'), '/ocean.html');
    assert.equal(await page.locator('[data-camera-motion]').count(), 0);
    assert.equal(await page.locator('[data-book]').count(), 0);
    assert.equal(await page.locator('#faq details').count(), 3);
    assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').some(entry => entry.name.endsWith('/daybreak/faq.js'))), false);
    assert.equal(await page.locator('#bookshelf-link').getAttribute('href'), '/bookshelf/');
    assert.equal(await page.locator('.daybreak-chromatic-face').evaluate((node) => getComputedStyle(node).color), 'rgb(8, 8, 8)');
    assert.equal(await page.locator('.daybreak-chromatic .layer-warm').evaluate((node) => getComputedStyle(node).color), 'rgb(191, 112, 74)');
    assert.equal(await page.locator('.daybreak-track .dv-track-seg').count(), 3);
    assert.equal(await page.locator('.dv-track-dot').count(), 1);
    assert.equal(await page.locator('.daybreak-descent').isVisible(), true);
    const structure = await assertPageStructure(page);
    assert.deepEqual(structure.sections, ['about', 'projects', 'experience']);
    assert.ok(structure.aboutPortrait && !structure.aboutCta && !structure.hasIntro);
    assert.equal(structure.aboutCompany, 'https://twimbit.com');
    // The section and reading links share one row. The theme switch stays in the bar.
    assert.deepEqual(structure.bar.labels, ['About', 'Projects', 'Experience', 'Contact', 'Writing', 'Bookshelf']);
    assert.ok(structure.bar.offCentre <= 1, `bar is ${structure.bar.offCentre}px off centre at ${width}px`);
    assert.ok(structure.bar.contained && structure.bar.rows === 1, `bar does not hold its links in one row at ${width}px`);
    assert.ok(structure.bar.smallest >= 40, `a ${structure.bar.smallest}px target in the bar at ${width}px`);
    assert.doesNotMatch(structure.header, /Anshul/);
    assert.match(structure.barPaint, /^linear-gradient/);
    if (width === 390 || width === 1440) await verifySectionMark(page);
    assert.deepEqual(await page.locator('.daybreak-action, .daybreak-switch, .daybreak-resume-download').evaluateAll(
      nodes => [...new Set(nodes.map(node => getComputedStyle(node).borderRadius))]), ['999px']);
    assert.deepEqual(await page.locator('#file-sage .dv-find-art img').evaluateAll(images=>images.map(img=>img.getAttribute('src'))), ['/assets/portfolio/sage-home.png','/assets/portfolio/sage-health-trends.jpg']);
    assert.equal(await page.locator('#file-rim-rush .dv-find-art img').getAttribute('src'), '/assets/portfolio/rim-rush-home.jpg');
    assert.equal(await page.getByRole('link', {name: /Try Rim Rush/}).count(), 0);
    assert.equal(await page.locator('#file-rim-rush a').count(), 1);
    assert.equal(await page.locator('#file-rim-rush + #file-openclaw').count(), 1);
    assert.equal(await page.getByRole('link', { name: 'Current portfolio' }).count(), 0);
    if (width === 320 || width === 390 || width === 1440) await verifyContact(page, width === 1440);
    if (width === 390 || width === 1440) await verifyFooter(page);
    const dayPalette = await palette(page);
    assert.ok(colourContrast(dayPalette.ink, dayPalette.sea) > 4.5);
    assert.ok(colourContrast(dayPalette.project, dayPalette.panel) > 4.5);
    assert.ok(colourContrast(dayPalette.label, dayPalette.footer) > 4.5);
    const links = await page.locator('#projects .project .dv-find').evaluateAll((nodes) => nodes.map((node) => node.href));
    assert.equal(links.length, 7);
    assert.ok(links.includes(entry + 'projects/rim-rush/'));
    assert.ok(links.every((link) => link.startsWith(entry + 'projects/')));
    const nightSwitch = page.getByRole('switch', { name: 'Night sky' });
    await nightSwitch.focus();
    await page.keyboard.press('Space');
    await page.waitForFunction(() => document.body.dataset.daybreakSky === 'night');
    assert.equal(await nightSwitch.getAttribute('aria-checked'), 'true');
    const nightPalette = await palette(page);
    assert.notEqual(nightPalette.sea, dayPalette.sea);
    assert.ok(colourContrast(nightPalette.ink, nightPalette.sea) > 4.5);
    assert.deepEqual(await nightSwitch.locator('svg > *').evaluateAll(marks => marks.map(mark => getComputedStyle(mark).opacity)), ['0', '1'], 'the switch shows the moon at night');
    assert.equal(await page.locator('video source').count(), 0, 'reduced motion should never fetch a clip');
    assert.equal(await page.getByRole('button', { name: 'Pause ocean motion' }).count(), 0);
    const cases = [390, 1440].includes(width) ? links : [links[1]];
    for (const link of cases) {
      assert.equal((await page.goto(link)).status(), 200);
      const caseMode = page.getByRole('switch', {name: 'Night sky'});
      if (link.endsWith('/rae/')) {
        assert.match(await page.locator('#story-what').textContent(), /350\+ enterprise users/);
        assert.match(await page.locator('.case-outcome').textContent(), /Rae was directly responsible for RM 80M in TCV growth/);
        assert.match(await page.locator('.case-outcome').textContent(), /15 to 175 in two months/);
      }
      if (link.endsWith('/reengage/')) {
        assert.match(await page.locator('.case-outcome').textContent(), /delivered RM 300K\+ in TCV and 120 qualified leads per month/);
        assert.match(await page.locator('.case-outcome').textContent(), /400\+ leads in under four months/);
        assert.match(await page.locator('.case-outcome').textContent(), /earlier pilot/);
      }
      if (link.endsWith('/sage/')) {
        assert.match(await page.locator('#case-evidence').textContent(), /Lovable, Supabase, and Claude API/);
        assert.equal(await page.locator('[data-screen-slide][data-screen-portrait]').count(),8);
        assert.match(await page.locator('meta[property="og:image"]').getAttribute('content'),/sage-home\.png$/);
      }
      if (link.endsWith('/rim-rush/')) {
        const play = page.getByRole('link', {name: /Try Rim Rush/});
        assert.equal(await play.getAttribute('href'), 'https://anshulmao.github.io/rim-rush/');
        assert.equal(await play.evaluate(node => getComputedStyle(node).borderRadius), '999px');
        assert.equal(await page.locator('[data-screen-slide]').count(), 6);
        assert.match(await page.locator('[data-screen-slide] img').first().getAttribute('src'), /rim-rush-home/);
        if (width === 390 || width === 1440) await verifyFooter(page, false);
      }
      assert.equal(await page.locator('.daybreak-project').count(), 1);
      assert.equal(await page.locator('#bookshelf-link').getAttribute('href'), '/bookshelf/');
      await page.waitForFunction(() => document.body.dataset.daybreakSky === 'night');
      assert.equal(await caseMode.getAttribute('aria-checked'), 'true');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Night case overflows at ${width}px: ${link}`);
      assert.ok(await page.locator('main h1').evaluate(node => getComputedStyle(node).fontFamily.includes('Manrope')));
      await caseMode.click();
      await page.waitForFunction(() => document.body.dataset.daybreakSky === 'day');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Day case overflows at ${width}px: ${link}`);
      const palette = await page.evaluate(() => {
        const theme = getComputedStyle(document.body);
        return [theme.getPropertyValue('--ink').trim(), theme.getPropertyValue('--bg').trim(), theme.getPropertyValue('--soft').trim()];
      });
      assert.ok(colourContrast(palette[0], palette[1]) > 4.5);
      assert.ok(colourContrast(palette[2], palette[1]) > 4.5);
      assert.equal(await page.locator('.dv-project-links [data-project-link]').count() >= 1, true);
      if (process.env.DAYBREAK_CAMERA_SHOTS && width === 1440) {
        await fs.mkdir(process.env.DAYBREAK_CAMERA_SHOTS, {recursive: true});
        await page.screenshot({path: path.join(process.env.DAYBREAK_CAMERA_SHOTS, `case-${new URL(link).pathname.split('/')[2]}-day.png`)});
      }
      if (await page.locator('.screen-controls').count()) {
        await page.locator('.screen-strip').press('ArrowRight');
        await page.waitForFunction(() => document.querySelector('.screen-controls output').value.startsWith('2 /'));
        await page.locator('.screen-strip').press('ArrowLeft');
        await page.waitForFunction(() => document.querySelector('.screen-controls output').value.startsWith('1 /'));
        await page.locator('.screen-strip').press('End');
        await page.waitForFunction(() => document.querySelector('[data-screen-slide]:last-child').dataset.coverflowCurrent === 'true');
        assert.equal(await page.getByRole('button', {name:'Next image'}).getAttribute('aria-disabled'), 'false');
        await page.locator('.screen-strip').press('ArrowRight');
        await page.waitForFunction(() => document.querySelector('.screen-controls output').value.startsWith('1 /'));
        await page.locator('.screen-strip').press('End');
        await page.waitForFunction(() => document.querySelector('[data-screen-slide]:last-child').dataset.coverflowCurrent === 'true');
        const activeImage = page.locator('[data-screen-slide] .screen-view').last();
        await activeImage.click();
        const detail = page.locator('.screen-lightbox');
        await detail.waitFor({state:'visible'});
        assert.equal(await detail.getByRole('link', {name:'Open original'}).evaluate(link => link.href), await activeImage.evaluate(link => link.href));
        assert.ok(await detail.locator('img').getAttribute('alt'));
        await page.keyboard.press('Escape');
        await detail.waitFor({state:'hidden'});
        assert.ok(await activeImage.evaluate(node => document.activeElement === node));
        await page.locator('.screen-strip').press('Home');
        await page.waitForFunction(() => document.querySelector('.screen-controls output').value.startsWith('1 /'));
      }
      await caseMode.click();
      await page.waitForFunction(() => document.body.dataset.daybreakSky === 'night');
      await page.locator('.dv-crumb > a[href="/#projects"]').click();
      await page.waitForURL(entry + '#projects');
      await page.waitForFunction(() => document.body.dataset.daybreakSky === 'night');
    }
    assert.equal((await page.goto(entry + 'bookshelf/')).status(), 200);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Bookshelf overflows at ${width}px`);
    assert.equal(await page.locator('[data-book]').count(), 8);
    assert.equal(await page.locator('[data-book][aria-pressed="true"]').count(), 1);
    assert.equal(await page.locator('[data-caption-status]').textContent(), 'Currently reading');
    await page.close();
  }

  await verifyTallWindow();

  const oceanEntry = await browser.newPage({javaScriptEnabled: false, reducedMotion: 'reduce'});
  assert.equal((await oceanEntry.goto(entry + 'ocean.html')).status(), 200);
  assert.equal(await oceanEntry.locator('.surface-copy h1').textContent(), 'Welcome to my reef.');
  assert.equal(await oceanEntry.locator('#dive').count(), 1);
  await oceanEntry.close();

  const routes = await browser.newPage({ reducedMotion: 'reduce' });
  for (const [from, to, anchor] of [
    ['/profile.html?utm_source=linkedin#work', '/?utm_source=linkedin#projects', 'projects'],
    ['/profile.html#resume', '/#resume', 'resume'],
    ['/#bookshelf', '/bookshelf/', 'bookshelf'],
    ['/profile.html#rae', '/#rae', 'rae'],
    ['/design-lab/daybreak/#work', '/#projects', 'projects'],
    ['/design-lab/daybreak/#file-sage', '/#file-sage', 'file-sage'],
    ['/design-lab/daybreak/rae/?utm_source=linkedin#case-evidence', '/projects/rae/?utm_source=linkedin#case-evidence', 'case-evidence'],
    ['/projects/rae/index.html#story-outcome', '/projects/rae/index.html#story-outcome', 'story-outcome'],
  ]) {
    await routes.goto(base + from);
    await routes.waitForURL(base + to);
    const target = routes.locator('#' + anchor);
    assert.equal(await target.count(), 1);
    await routes.waitForFunction((id) => {
      const r = document.getElementById(id)?.getBoundingClientRect();
      return r && r.top < innerHeight && r.bottom > -6;
    }, anchor);
    await routes.reload();
    await routes.waitForURL(base + to);
    assert.equal(await target.count(), 1, 'bookmark must survive a reload');
  }
  // The public root and compatibility reading aliases stay on Daybreak; the older reading design has its own opt-in URL.
  await routes.goto(entry);
  assert.equal(await routes.locator('#daybreak-title').count(), 1);
  assert.equal((await routes.goto(entry + 'classic.html')).status(), 200);
  assert.equal(await routes.locator('.dv-hero').count(), 1);
  assert.equal(await routes.locator('#daybreak-title').count(), 0);
  assert.equal(await routes.locator('meta[name="robots"]').getAttribute('content'), 'noindex,follow');
  await routes.locator('.dv-tabs').getByRole('link', {name: 'Projects', exact: true}).click();
  await routes.waitForURL(entry + 'classic.html#projects');
  assert.equal(await routes.locator('#projects').count(), 1);
  await routes.reload();
  await routes.waitForURL(entry + 'classic.html#projects');
  await routes.getByRole('link', {name: 'Daybreak portfolio', exact: true}).click();
  await routes.waitForURL(entry);
  assert.equal(await routes.locator('#daybreak-title').count(), 1);
  await routes.goto(entry + 'privacy.html');
  assert.equal(await routes.locator('.daybreak-utility').count(), 1);
  assert.equal(await routes.getByRole('heading', {name: 'Privacy', exact: true}).count(), 1);
  assert.equal(await routes.locator('main [data-analytics-toggle]').count(), 1);
  assert.equal(await routes.locator('footer [data-analytics-toggle]').count(), 0);
  await routes.getByRole('switch', {name: 'Night sky'}).click();
  assert.equal(await routes.locator('body').getAttribute('data-daybreak-sky'), 'night');
  await routes.goto(entry + '404.html');
  assert.equal(await routes.locator('body').getAttribute('data-daybreak-sky'), 'night');
  assert.equal(await routes.getByRole('heading', {name: 'This part of the reef is uncharted.'}).count(), 1);
  // Then distinguish the old world bookmark at the canonical root from the legacy reading alias.
  const reefNavigation = routes.waitForEvent('framenavigated', {
    predicate: (frame) => frame === routes.mainFrame() && frame.url() === entry + 'ocean.html?utm_source=legacy#work',
  });
  await routes.goto(entry + '?utm_source=legacy#work');
  await reefNavigation;
  assert.equal(new URL(routes.url()).pathname, '/ocean.html');
  assert.equal(new URL(routes.url()).searchParams.get('utm_source'), 'legacy');
  await routes.close();

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
  await context.route('**/*', (route) =>
    route.request().url().startsWith(base + '/') ? route.continue() : route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(entry);
  const mode = page.getByRole('switch', { name: 'Night sky' });
  assert.equal(await page.getByRole('button', { name: 'Pause ocean motion' }).count(), 0);
  const dawn = '[data-scene=dawn] canvas';
  const night = '[data-scene=night] canvas';

  const shotFolder = process.env.DAYBREAK_CAMERA_SHOTS;
  if (shotFolder) await fs.mkdir(shotFolder, { recursive: true });
  async function cameraCheck(page, label) {
    const read = async () => page.locator('.daybreak-camera').evaluate((stage) => {
      const value = (property) => parseFloat(stage.style.getPropertyValue(property));
      return {
        lift: value('--camera-lift'), shallowLift: value('--camera-shallow-lift'),
        depthLift: value('--camera-deep-lift'),
        featherStart: value('--camera-feather-start'), featherEnd: value('--camera-feather-end'), fadeEnd: value('--camera-fade-end'),
        mask: getComputedStyle(stage.querySelector('.daybreak-camera-under')).maskImage,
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
    const clock = await page.locator(dawn).getAttribute('data-motion-time');
    await page.waitForFunction(time => Number(document.querySelector('[data-scene=dawn] canvas').dataset.motionTime) > Number(time), clock, {timeout: 5000});
    assert.ok(crossing.lift < -110 && crossing.zenith < surface.zenith - 100, label + ': horizon and camera move upward');
    assert.ok(Math.abs(crossing.top) < 2, label + ': view stays pinned while the page scrolls');
    assert.ok(crossing.shallowLift < crossing.depthLift * 2, label + ': near and far layers move at different rates');
    assert.ok(crossing.featherStart > 0 && crossing.featherEnd < 100, label + ': soft waterline visibly crosses the frame');
    assert.ok(crossing.featherEnd-crossing.featherStart>20&&crossing.mask.includes('linear-gradient'),label+': the crossing blends both moving layers across a broad band');
    await shot('crossing');
    await move(.84);
    const deep = await read();
    assert.ok(deep.lift < crossing.lift && deep.featherStart < crossing.featherStart, label + ': going deeper raises the waterline');
    await shot('submerged');
    await move(1);
    assert.equal((await read()).fadeEnd,0,label+': the stage clears to the actual page background');
    if (shotFolder) {
      await page.evaluate(() => document.querySelector('#about').scrollIntoView({ block: 'start' }));
      await page.waitForTimeout(700);
      await shot('about');
      await page.evaluate(() => document.querySelector('#experience').scrollIntoView({ block: 'start' }));
      await page.waitForTimeout(700);
      await shot('experience');
      await page.evaluate(() => document.querySelector('.daybreak-contact-inner').scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(700);
      await shot('contact');
      await page.evaluate(() => document.querySelector('#faq').scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(700);
      await shot('faq');
    }
    await move(.53);
    assert.deepEqual(await read(), crossing, label + ': scrolling back restores the same perspective and refraction');
    await move(0);
    assert.equal((await read()).mask, surface.mask, label + ': scrolling up recovers the surface');
  }
  async function continuousMotion(selector) {
    await page.waitForFunction((s) => Number(document.querySelector(s)?.dataset.motionTime) > .2, selector);
    const before = await page.locator(selector).getAttribute('data-motion-time');
    await page.waitForTimeout(350);
    const after = await page.locator(selector).getAttribute('data-motion-time');
    assert.ok(Number(after) > Number(before), 'surface clock advances continuously');
    assert.equal(await page.locator(selector).evaluate((c) => c.classList.contains('is-playing')), true);
  }
  assert.equal(await page.locator(night).count(), 0, 'night should lazy-load');
  await continuousMotion(dawn);
  assert.equal(await page.locator('[data-sighting="passing"]').count(), 0);
  await cameraCheck(page, 'desktop');
  await page.evaluate(() => document.querySelector('#experience').scrollIntoView());
  await page.waitForTimeout(100);
  const track = page.locator('.dv-track-bar');
  const firstDot = await track.locator('.dv-track-dot').evaluate((node) => node.offsetTop);
  await page.evaluate(() => scrollBy(0, 300));
  await page.waitForTimeout(100);
  assert.ok(await track.locator('.dv-track-dot').evaluate((node) => node.offsetTop) > firstDot, 'career dot moves down as the reader scrolls');
  const frozen = await page.locator(dawn).getAttribute('data-motion-time');
  await page.waitForTimeout(240);
  assert.equal(await page.locator(dawn).getAttribute('data-motion-time'), frozen);
  async function checkArrowAlignment(view) {
    const offset = await view.locator('#faq').evaluate(section => {
      const center = icon => {
        const rect = icon.getBoundingClientRect();
        return rect.left + rect.width / 2;
      };
      const arrow = center(section.querySelector('[data-faq-ai] form button svg'));
      return Math.max(...Array.from(section.querySelectorAll('summary svg'), icon => Math.abs(center(icon) - arrow)));
    });
    assert.ok(offset < 1, 'send arrow aligns with FAQ chevrons, offset ' + offset + 'px');
  }
  async function checkFlatArrow(arrow) {
    const paint = await arrow.evaluate(node => {
      const style = getComputedStyle(node);
      return {image: style.backgroundImage, shadow: style.boxShadow, border: style.borderTopWidth,
        width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height};
    });
    assert.equal(paint.image, 'none', 'FAQ arrow has no gradient');
    assert.equal(paint.shadow, 'none', 'FAQ arrow has no metallic bevel or shadow');
    assert.equal(paint.border, '0px', 'FAQ arrow has no surrounding border');
    assert.ok(paint.width >= 44 && paint.height >= 44, 'FAQ arrow keeps a 44px tap target');
  }
  const accordion = page.locator('#faq');
  await accordion.getByText('Where are you based, and are you open to relocation?', {exact: true}).click();
  assert.equal(await accordion.locator('details[open]').count(), 1);
  await accordion.getByText('What are your hobbies?', {exact: true}).focus();
  await page.keyboard.press('Enter');
  assert.equal(await accordion.locator('details[open]').count(), 1);
  assert.match(await accordion.locator('details[open]').textContent(), /basketball/);
  assert.equal(await accordion.locator('details[open] summary').evaluate((node) => getComputedStyle(node).paddingBottom), '4px');
  const question = 'What did you build for Rae?';
  const questionId = '690fabcf-b70e-4378-9bc4-1c956bc00728';
  let submitted;
  let rating;
  const holdAnswer = Promise.withResolvers();
  await page.route('**/api/ask', async route => {
    const payload = route.request().postDataJSON();
    if (route.request().method() === 'PATCH') {
      rating = payload;
      return route.fulfill({status: 204});
    }
    submitted = payload;
    await holdAnswer.promise;
    const events = [
      {type: 'delta', text: 'Anshul led product for '},
      {type: 'delta', text: '[Rae](/projects/rae/).'},
      {type: 'complete', id: questionId, sources: [{id: 'rae', title: 'Rae', url: '/projects/rae/', domain: 'Portfolio'}]},
    ];
    return route.fulfill({contentType: 'application/x-ndjson', body: events.map(event => JSON.stringify(event)).join('\n') + '\n'});
  });
  await accordion.locator('details[open] summary').click();
  const ai = accordion.locator('[data-faq-ai]');
  const input = ai.getByRole('textbox', {name: 'Question about Anshul'});
  await ai.scrollIntoViewIfNeeded();
  await ai.locator('.faq-ai-row').waitFor();
  const row = await ai.boundingBox();
  const previousRow = await accordion.locator('details').last().boundingBox();
  assert.ok(Math.abs(previousRow.y + previousRow.height - row.y) < 2, 'no extra gap before the input');
  assert.ok(Math.abs((await ai.locator('.faq-ai-row').boundingBox()).width - previousRow.width) < 2, 'input spans the entire FAQ row');
  await checkArrowAlignment(page);
  await input.click();
  assert.ok(await input.evaluate(node => node === document.activeElement));
  assert.ok(Math.abs((await input.boundingBox()).y - row.y) < 22, 'input is inline with the other questions');
  assert.equal(await ai.locator('summary').count(), 0);
  await checkFlatArrow(ai.getByRole('button', {name: 'Send question'}));
  assert.equal(await ai.getByRole('button', {name: 'Reset', exact: true}).count(), 0);
  await input.fill(question);
  assert.equal(await input.inputValue(), question);
  await checkFlatArrow(ai.getByRole('button', {name: 'Send question'}));
  await checkArrowAlignment(page);
  await input.press('Enter');
  await ai.getByText('Exploring the universe…', {exact: true}).waitFor();
  assert.ok((await ai.locator('.faq-ai-turn').boundingBox()).y - row.y < 160, 'response stays close to the input');
  if (shotFolder) await accordion.screenshot({path: path.join(shotFolder, 'desktop-inline-thinking.png')});
  assert.equal(await input.inputValue(), question);
  assert.equal(await ai.getByRole('button', {name: 'Stop generating'}).count(), 1);
  holdAnswer.resolve();
  await ai.getByRole('button', {name: 'Copy response'}).waitFor();
  if (shotFolder) await accordion.screenshot({path: path.join(shotFolder, 'desktop-inline-complete.png')});
  assert.deepEqual(submitted, {question, previous: []});
  assert.equal(await ai.getByRole('link', {name: 'Rae', exact: true}).getAttribute('href'), '/projects/rae/');
  const feedbackSaved = page.waitForResponse(response => response.url().endsWith('/api/ask') && response.request().method() === 'PATCH');
  await ai.getByRole('button', {name: 'Helpful', exact: true}).click();
  await ai.getByRole('button', {name: 'Helpful', exact: true, pressed: true}).waitFor();
  await feedbackSaved;
  assert.deepEqual(rating, {id: questionId, feedback: 'up'});
  assert.equal(await ai.getByRole('button', {name: 'Retry response'}).count(), 0);
  assert.equal(await ai.getByRole('button', {name: 'Reset', exact: true}).count(), 1);
  await ai.getByRole('button', {name: 'Reset', exact: true}).click();
  assert.equal(await input.inputValue(), '');
  await accordion.getByText('What are your hobbies?', {exact: true}).click();
  await accordion.getByRole('link', {name: 'bookshelf', exact: true}).click();
  await page.waitForURL(entry + 'bookshelf/');
  assert.equal(await page.getByRole('heading', {name: 'Bookshelf', exact: true}).count(), 1);
  assert.equal(await page.locator('[data-book]').count(), 8);
  assert.equal(await page.getByRole('group', {name: 'Currently reading books'}).locator('[data-book]').count(), 3);
  assert.equal(await page.getByRole('group', {name: 'Completed books'}).locator('[data-book]').count(), 5);
  assert.equal(await page.locator('[data-book=mom-test]').getAttribute('data-status'), 'Completed');
  assert.equal(await page.locator('[data-book=game-frame]').getAttribute('data-author'), 'Aaron Dignan');
  if (shotFolder) await page.screenshot({path: path.join(shotFolder, 'desktop-bookshelf-default.png')});
  const shelf = page.locator('[data-bookshelf]');
  const selfishGene = shelf.locator('[data-book=selfish-gene]');
  const topInShelf = (book) => book.evaluate((node) => node.getBoundingClientRect().top - node.parentElement.getBoundingClientRect().top);
  const beforeSelection = await topInShelf(selfishGene);
  await selfishGene.click();
  assert.equal(await selfishGene.getAttribute('aria-pressed'), 'true');
  await page.waitForTimeout(400);
  assert.ok(await topInShelf(selfishGene) < beforeSelection - 20, 'selected spine lifts out from its shelf');
  assert.equal(await page.locator('[data-cover-id]').getAttribute('data-cover-id'), 'selfish-gene');
  await page.keyboard.press('ArrowRight');
  assert.equal(await shelf.locator('[data-book=blind-watchmaker]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('[data-caption-title]').textContent(), 'The Blind Watchmaker');
  assert.equal(await page.locator('[data-caption-author]').textContent(), 'Richard Dawkins');
  assert.equal(await page.locator('[data-caption-status]').textContent(), 'Completed');
  assert.equal(await page.locator('[data-cover-id]').getAttribute('data-cover-id'), 'blind-watchmaker');
  await page.waitForTimeout(400);
  if (shotFolder) await page.screenshot({path: path.join(shotFolder, 'desktop-bookshelf-page.png')});
  const interruption = await shelf.evaluate(el => {
    const cover = el.querySelector('[data-book-cover]');
    const select = id => el.querySelector('[data-book="' + id + '"]').click();
    select('game-frame');
    const [turn] = cover.getAnimations();
    turn.pause();
    turn.currentTime = 160;
    const edge = cover.getBoundingClientRect().right;
    select('escaping-build-trap');
    const jump = Math.abs(cover.getBoundingClientRect().right - edge);
    turn.finish();
    select('escaping-build-trap');
    return {jump, id:cover.dataset.coverId, replay:cover.getAnimations().length};
  });
  assert.ok(interruption.jump < 1, 'changing books mid-turn never rewinds the cover');
  assert.equal(interruption.id, 'escaping-build-trap');
  assert.equal(interruption.replay, 0, 'reselecting a book does not replay the turn');
  await page.getByRole('link', {name: 'Back to portfolio'}).click();
  await page.waitForURL(entry);
  await continuousMotion(dawn);

  await mode.click();
  await page.waitForFunction(() => document.body.dataset.daybreakSky === 'night');
  assert.equal(await mode.getAttribute('aria-checked'), 'true');
  await continuousMotion(night);
  if (shotFolder) await page.screenshot({ path: path.join(shotFolder, 'desktop-night.png') });
  const dayTime = await page.locator(dawn).getAttribute('data-motion-time');
  await page.waitForTimeout(180);
  assert.equal(await page.locator(dawn).getAttribute('data-motion-time'), dayTime);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction((s) => !document.querySelector(s).classList.contains('is-playing'), night);
  assert.equal(await page.locator(night).isVisible(), false);
  assert.deepEqual(errors, []);
  await context.close();

  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'no-preference' });
  await phone.goto(entry);
  await phone.waitForFunction(() => Number(document.querySelector('[data-scene=dawn] canvas').dataset.motionTime) > .2);
  await phone.waitForFunction(() => document.querySelector('.daybreak-camera').dataset.cameraProgress === '0.000');
  await cameraCheck(phone, 'phone');
  await phone.locator('[data-faq-ai]').scrollIntoViewIfNeeded();
  await phone.locator('.faq-ai-row').waitFor();
  await phone.getByRole('textbox', {name: 'Question about Anshul'}).waitFor();
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'open FAQ stays within the phone viewport');
  await checkArrowAlignment(phone);
  const phoneFaq = phone.locator('[data-faq-ai]');
  const phoneInput = phoneFaq.getByRole('textbox', {name: 'Question about Anshul'});
  const phoneQuestions = [];
  await phone.route('**/api/ask', route => {
    phoneQuestions.push(route.request().postDataJSON());
    return phoneQuestions.length === 1
      ? route.fulfill({status: 503, json: {error: 'The FAQ is temporarily unavailable. Please try again later.'}})
      : route.fulfill({contentType: 'application/x-ndjson', body:
        JSON.stringify({type: 'delta', text: 'That detail is not in the portfolio.'}) + '\n' +
        JSON.stringify({type: 'complete', id: questionId, sources: []}) + '\n'});
  });
  await phoneInput.fill('How old is he');
  await phoneFaq.getByRole('button', {name: 'Send question'}).click();
  await phoneFaq.locator('.faq-ai-error').waitFor();
  assert.match(await phoneFaq.locator('.faq-ai-error').textContent(), /temporarily unavailable/);
  assert.equal(await phoneFaq.getByRole('link', {name: 'projects', exact: true}).getAttribute('href'), '#projects');
  assert.equal(await phoneFaq.getByRole('link', {name: 'experience', exact: true}).getAttribute('href'), '#experience');
  const retryArrow = phoneFaq.getByRole('button', {name: 'Retry question'});
  await checkFlatArrow(retryArrow);
  assert.equal(await phoneFaq.getByRole('button', {name: 'Retry response'}).count(), 0);
  assert.equal(await phoneFaq.getByRole('button', {name: 'Reset', exact: true}).count(), 1);
  await retryArrow.click();
  await phoneFaq.getByText('That detail is not in the portfolio.', {exact: true}).waitFor();
  assert.equal(await phoneFaq.locator('.faq-ai-fallback').count(), 0);
  assert.deepEqual(phoneQuestions, [
    {question: 'How old is he', previous: []},
    {question: 'How old is he', previous: []},
  ]);
  await phoneFaq.getByRole('button', {name: 'Reset', exact: true}).click();
  assert.equal(await phoneInput.inputValue(), '');
  assert.ok(await phoneInput.evaluate(node => node === document.activeElement));
  assert.equal(await phoneFaq.getByRole('button', {name: 'Reset', exact: true}).count(), 0);
  if (shotFolder) await phone.locator('[data-faq-ai]').screenshot({path: path.join(shotFolder, 'phone-generative-faq.png')});
  await phone.locator('#contact').getByRole('link', {name: 'Bookshelf', exact: true}).click();
  await phone.waitForURL(entry + 'bookshelf/');
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  if (shotFolder) await phone.screenshot({path: path.join(shotFolder, 'phone-bookshelf-page.png')});
  await phone.close();

  // In an embedded browser or a low-power context, WebGL can be unavailable.
  // The surface must still start on a fresh navigation, without a tap or video.
  const fallbackCanvas = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, deviceScaleFactor: 2.5, hasTouch: true, reducedMotion: 'no-preference' });
  await fallbackCanvas.addInitScript(() => {
    delete window.IntersectionObserver;
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      return /webgl/i.test(type) ? null : getContext.call(this, type, ...args);
    };
  });
  await fallbackCanvas.goto(entry);
  const surfacePixels = async (selector) => fallbackCanvas.locator(selector).evaluate(canvas =>
    Array.from(canvas.getContext('2d').getImageData(canvas.width * .25, canvas.height * .70, 60, 20).data));
  await fallbackCanvas.waitForFunction(() => {
    const canvas = document.querySelector('[data-scene=dawn] canvas');
    return canvas?.dataset.motionRenderer === '2d' && Number(canvas.dataset.motionTime) > .2;
  });
  // Compare against the entire decoded poster in a known pixel space. A
  // density-corrected srcset rectangle must never sample sky into the ocean.
  const seamError = await fallbackCanvas.locator(dawn).evaluate(canvas => {
    const expected = document.createElement('canvas');
    expected.width = canvas.width; expected.height = canvas.height;
    const ctx = expected.getContext('2d');
    ctx.drawImage(canvas.parentElement.querySelector('.shore-image'), 0, 0, expected.width, expected.height);
    const band = [Math.round(canvas.width * .29), Math.round(canvas.height * .62), Math.round(canvas.width * .42), 14];
    const a = ctx.getImageData(...band).data;
    // The fallback is now intentionally transparent over the far shoreline.
    // Compare the actual composited surface with its poster, not transparent
    // RGB values from the isolated water layer.
    ctx.drawImage(canvas, 0, 0);
    const b = ctx.getImageData(...band).data;
    let error = 0;
    for (let i = 0; i < a.length; i += 4) {
      for (let c = 0; c < 3; c++) error += Math.abs(a[i+c] - b[i+c]);
    }
    return error / (a.length / 4 * 3);
  });
  assert.ok(seamError < 30, 'water samples should resemble the same poster band, not a second sky: ' + seamError);
  const beforePixels = await surfacePixels(dawn);
  await fallbackCanvas.waitForTimeout(550);
  assert.notDeepEqual(await surfacePixels(dawn), beforePixels, 'the no-WebGL fallback repaints visible water pixels');
  await fallbackCanvas.locator('[data-daybreak-switch]').click();
  await fallbackCanvas.waitForFunction(() => {
    const canvas = document.querySelector('[data-scene=night] canvas');
    return canvas?.dataset.motionRenderer === '2d' && Number(canvas.dataset.motionTime) > .2;
  });
  await fallbackCanvas.emulateMedia({ reducedMotion: 'reduce' });
  await fallbackCanvas.waitForFunction(() => !document.querySelector('[data-scene=night] canvas').classList.contains('is-playing'));
  assert.equal(await fallbackCanvas.locator('[data-surface-running]').count(), 0);
  await fallbackCanvas.close();

  // A touch browser where neither canvas context is usable still gets CSS motion.
  const cssSurface = await browser.newPage({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, reducedMotion: 'no-preference'});
  await cssSurface.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await cssSurface.goto(base + '/profile.html');
  await cssSurface.waitForFunction(() => document.querySelector('[data-surface-running]'));
  const glint = () => cssSurface.locator('[data-scene=dawn]').evaluate(node => getComputedStyle(node, '::after').transform);
  const firstGlint = await glint();
  await cssSurface.waitForFunction(first => getComputedStyle(document.querySelector('[data-scene=dawn]'), '::after').transform !== first, firstGlint, {timeout:5000});
  assert.equal(await cssSurface.locator('.shore-motion.is-playing').count(), 0);
  await cssSurface.evaluate(() => scrollTo(0, document.querySelector('#projects').offsetTop));
  await cssSurface.waitForFunction(() => !document.querySelector('[data-surface-running]'));
  await cssSurface.evaluate(() => scrollTo({top: 0, behavior: 'instant'}));
  await cssSurface.waitForFunction(() => document.querySelector('[data-surface-running]'));
  await cssSurface.close();

  const dataSaver = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'no-preference' });
  await dataSaver.addInitScript(() => Object.defineProperty(navigator, 'connection', {
    configurable: true,
    value: Object.assign(new EventTarget(), { saveData: true }),
  }));
  await dataSaver.goto(entry);
  await dataSaver.locator('[data-daybreak-switch]').waitFor();
  await dataSaver.waitForTimeout(300);
  assert.equal(await dataSaver.locator('.shore-motion.is-playing').count(), 0, 'Save-Data should keep the still surfaces');
  assert.equal(await dataSaver.locator('[data-surface-paused]').count(), 1);
  assert.equal(await dataSaver.locator('[data-scene=dawn]').evaluate(node => getComputedStyle(node, '::after').animationName), 'none', 'Save-Data also pauses the CSS reflection');
  await dataSaver.close();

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
  await noJs.goto(base + '/profile.html#work');
  assert.ok(await noJs.locator('meta[name=robots][content="noindex,follow"]').count());
  assert.equal(await noJs.locator('#work').count(), 1);
  await noJs.goto(base + '/design-lab/daybreak/rae/');
  const fallback = noJs.getByRole('link', {name:'Continue to Rae'});
  assert.equal(await fallback.getAttribute('href'), '/projects/rae/');
  await fallback.click();
  await noJs.waitForURL(base + '/projects/rae/');
  await noJs.goto(entry + 'classic.html#projects');
  assert.equal(await noJs.locator('.dv-hero').count(), 1);
  assert.equal(await noJs.locator('#projects').count(), 1);
  await noJs.getByRole('link', {name: 'Daybreak portfolio', exact: true}).click();
  await noJs.waitForURL(entry);
  assert.equal(await noJs.locator('#projects .project').count(), 7);
  assert.equal(await noJs.locator('.daybreak-reading > section').first().getAttribute('id'), 'about');
  assert.equal(await noJs.locator('.shore-motion.is-playing').count(), 0);
  assert.equal(await noJs.locator('.daybreak-descent').isVisible(), true);
  assert.equal(await noJs.getByRole('heading', { name: 'Projects' }).isVisible(), true);
  const oceanLoad = noJs.waitForResponse((response) =>
    response.request().isNavigationRequest() && response.url() === base + '/ocean.html');
  await noJs.locator('.dive-link').click();
  assert.equal((await oceanLoad).status(), 200, 'Dive in reaches the playable route on the same deployment');
  await noJs.waitForURL(base + '/ocean.html');
  console.log('Daybreak: ordered About/Projects/Experience, link labels and actual PDF download, Day/Night contrast and keyboard switch, rare sighting, continuous animation per sky, FAQ accordion, standalone bookshelf interaction, themed project and utility pages, persistent Day/Night, reversible camera, six widths and cases, no-WebGL startup, Save-Data, offscreen/reduced-motion/no-JS passed');
} finally {
  await browser?.close();
  server.close();
}
