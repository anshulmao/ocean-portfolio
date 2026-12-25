// Production UI regression: reading and ocean routes share their type/control
// system, fit small screens, and keep keyboard, no-JS and reduced-motion paths.
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {launchBrowser} from './browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const out = path.resolve(process.env.UI_REVIEW_OUT || path.join(root, '.taste-skill/ui-review'));
await fs.mkdir(out, {recursive:true});
const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.glb':'model/gltf-binary','.mp4':'video/mp4','.webm':'video/webm'};
const server = http.createServer(async (req, res) => {
  let file = path.resolve(dist, '.' + decodeURIComponent(new URL(req.url, 'http://local').pathname));
  if (!file.startsWith(dist + path.sep) && file !== dist) { res.writeHead(403).end(); return; }
  try {
    if ((await fs.stat(file)).isDirectory()) file = path.join(file, 'index.html');
    res.writeHead(200, {'Content-Type':types[path.extname(file)] || 'application/octet-stream'});
    res.end(await fs.readFile(file));
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await launchBrowser({args:['--enable-unsafe-swiftshader']});
const failures = [], results = [];
async function check(name, run) {
  try { await run(); results.push({name,pass:true}); console.log('PASS', name); }
  catch(error) { failures.push(name); results.push({name,pass:false,error:error.message}); console.error('FAIL', name, error.message); }
}
async function fit(page, selector = 'html') {
  assert.ok(await page.locator(selector).evaluate(el => el.scrollWidth <= el.clientWidth + 1), `${selector} overflows horizontally`);
}
async function checkLedger(page, selector, count) {
  const rows = await page.locator(selector + ' > div').evaluateAll(items => items.map(row => {
    const label = row.querySelector('dt'), value = row.querySelector('dd').getBoundingClientRect();
    const icon = label.querySelector('.log-icon').getBoundingClientRect(), name = label.getBoundingClientRect();
    return Math.abs(icon.y + icon.height / 2 - (name.y + name.height / 2)) <= 1 &&
      name.right < value.left && Math.abs(name.y + name.height / 2 - (value.y + value.height / 2)) <= 1 &&
      Math.abs(value.right - row.getBoundingClientRect().right) <= 1;
  }));
  assert.equal(rows.length, count);
  assert.ok(rows.every(Boolean), selector + ' should align icon, label and right-aligned value on one row');
}
// The controls the surface hero shows: ids, or the words of a link without one.
const heroControls = page => page.locator('.hero :is(button,a)').evaluateAll(controls =>
  controls.filter(control => control.getClientRects().length).map(control => control.id || control.textContent.trim()));
async function shot(page, name, fullPage = false) {
  await page.screenshot({path:path.join(out, name + '.png'),fullPage,animations:'disabled'});
}
try {
  await check('phone entry loads the reading page and the ocean is opt-in', async () => {
    const page = await browser.newPage({viewport:{width:390,height:844}, isMobile:true, hasTouch:true});
    const worldRequests = [];
    page.on('request', request => {
      if (/\/(world\.js|three\.module\.min\.js)$/.test(new URL(request.url()).pathname)) worldRequests.push(request.url());
    });
    try {
      await page.goto(base);
      assert.equal(await page.locator('body.reading-page').count(),1);
      assert.deepEqual(worldRequests,[]);
      await page.getByRole('link',{name:'Dive in',exact:true}).first().click();
      // The phone's hero is the desktop's: both ways into the water and both links are on screen, with nothing folded away.
      await page.locator('#dive').waitFor({state:'visible'});
      assert.deepEqual(await heroControls(page), ['dive','guided-dive','plan-dive','Read the work']);
      assert.match(await page.locator('#guided-dive').innerText(), /^Guided dive\s*4 min$/);
      assert.equal((await page.locator('#plan-dive').innerText()).trim(), 'Map');
      assert.equal(await page.locator('#surface-choices, #surface-map, .mobile-surface-hints, .view-controls').count(), 0);
      // The portfolio is not hidden behind the hero on a phone: its door stays beside Settings.
      assert.deepEqual(await page.locator('.surface-nav a').evaluateAll(links => links.filter(link => link.getClientRects().length).map(link => link.textContent)), ['Projects']);
      await page.getByRole('link',{name:'Read the work',exact:true}).tap();
      await page.locator('body.reading-page').waitFor();
    } finally { await page.close(); }
  });
  await check('the sky chosen on the reading page is the sky the ocean opens under', async () => {
    const page = await browser.newPage({viewport:{width:390,height:844}, isMobile:true, hasTouch:true});
    try {
      await page.goto(base);
      await page.getByRole('switch', {name:'Night sky'}).click();
      await page.waitForFunction(() => document.body.dataset.daybreakSky === 'night');
      await page.getByRole('link',{name:'Dive in',exact:true}).first().click();
      // The page is written for day; the ocean turns it to night itself, before the scene is ready.
      await page.waitForFunction(() => /\/ocean\.html$/.test(location.pathname) && document.documentElement.dataset.theme === 'night' && document.documentElement.dataset.skyPreset === 'night', null, {timeout:30000});
      assert.equal(await page.evaluate(() => localStorage.getItem('ocean-theme')), null, 'a carried sky is not stored as the ocean’s own choice');
      // A sky chosen in the ocean itself comes first: the reading site's switch no longer decides.
      await page.evaluate(() => localStorage.setItem('ocean-theme', 'day'));
      await page.reload();
      await page.waitForFunction(() => window.oceanArchive && window.oceanProfile, null, {timeout:30000});
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'day');
    } finally { await page.close(); }
  });
  await check('the reading site and the ocean share one typeface file, one action shape, one focus ring and one brand line', async () => {
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    const fonts = new Set();
    page.on('request', request => { const file = new URL(request.url()).pathname; if (file.endsWith('.woff2')) fonts.add(file); });
    // What one site shows: its brand line, its headline's face, its primary and secondary action, and its focus ring.
    const look = selectors => page.evaluate(async ({brand, role, headline, primary, secondary, link}) => {
      await document.fonts.ready;
      const get = selector => document.querySelector(selector), style = selector => getComputedStyle(get(selector));
      const action = selector => { const s = style(selector); return {radius:s.borderRadius, fill:s.backgroundImage, ink:s.color, weight:s.fontWeight, size:s.fontSize}; };
      get(link).focus();
      const ring = style(link);
      return {
        name: get(brand).firstChild.textContent.trim(), role: get(role).textContent.trim(),
        brandFace: style(brand).fontFamily, brandWeight: style(brand).fontWeight, headlineFace: style(headline).fontFamily, headlineWeight: style(headline).fontWeight,
        primary: action(primary), secondary: action(secondary), ring: [ring.outlineStyle, ring.outlineWidth, ring.outlineOffset].join(' ')
      };
    }, selectors);
    try {
      await page.goto(base);
      const reading = await look({brand:'.top .brand', role:'.shore-copy > p, .shore p', headline:'.shore h1', primary:'.daybreak-action--solid', secondary:'.daybreak-action.work-link', link:'.top nav a'});
      assert.deepEqual(await page.locator('.top nav a').allTextContents(), ['About','Projects','Experience','Contact','Bookshelf']);
      await page.goto(new URL('ocean.html', base).href, {waitUntil:'domcontentloaded'});
      await page.locator('#dive').waitFor({state:'visible', timeout:30000});
      const ocean = await look({brand:'.wordmark', role:'.wordmark span', headline:'.hero .surface-copy h1', primary:'#dive', secondary:'#guided-dive', link:'.surface-nav a'});
      assert.deepEqual(await page.locator('.surface-nav a').allTextContents(), ['About','Experience','Projects','Résumé','Contact']);
      assert.equal(ocean.name, reading.name);
      assert.equal(ocean.role, reading.role);
      assert.equal(reading.role, 'AI product manager · Kuala Lumpur');
      for (const face of [reading.brandFace, reading.headlineFace, ocean.brandFace, ocean.headlineFace]) assert.match(face, /^Manrope/);
      assert.equal(ocean.brandWeight, reading.brandWeight);
      assert.ok(Number(ocean.headlineWeight) >= 700 && Number(reading.headlineWeight) >= 700, 'both headlines are set in the display weight');
      // One action recipe: the same pill, brushed fill, ink and type on both sites, solid for the primary action.
      assert.equal(reading.primary.radius, '999px');
      assert.deepEqual(ocean.primary, reading.primary);
      assert.deepEqual(ocean.secondary, reading.secondary);
      assert.notEqual(ocean.primary.fill, ocean.secondary.fill);
      assert.equal(ocean.ring, reading.ring);
      assert.equal(ocean.ring, 'solid 2px 3px');
      // One file for both sites, so the dive finds the face already in the cache.
      assert.deepEqual([...fonts], ['/assets/fonts/manrope.woff2']);
    } finally { await page.close(); }
  });
  for (const width of [320,390,768,1440]) {
    await check(`reading page ${width}px, both colour schemes`, async () => {
      for (const colorScheme of ['light','dark']) {
        const page = await browser.newPage({viewport:{width,height:900},colorScheme});
        try {
          await page.goto(base);
          if (colorScheme === 'dark' && await page.locator('body').getAttribute('data-daybreak-sky') !== 'night') {
            await page.getByRole('switch', {name:'Night sky'}).click();
          }
          await page.evaluate(() => document.fonts.ready);
          await page.locator('img').evaluateAll(images => Promise.all(images.map(image => { image.loading='eager'; return image.decode().catch(() => {}); })));
          await fit(page);
          for (const [selector, backdrop] of [
            ['#about p', 'body'],
            ['#projects .dv-find-line', '#projects .dv-find'],
            ['#experience h2', 'body'],
            ['#contact .daybreak-contact-label > span', '.daybreak-contact-link'],
            ['#contact .daybreak-contact-summary > p', '.daybreak-contact-inner'],
          ]) {
            const contrast = await page.locator(selector).first().evaluate((el, backdrop) => {
              const channels = color => color.match(/[\d.]+/g).map(Number);
              const luminance = values => {
                const rgb = values.slice(0, 3).map(n => n / 255).map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4);
                return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
              };
              const body = channels(getComputedStyle(document.body).backgroundColor);
              const front = channels(getComputedStyle(el).color);
              const surface = channels(getComputedStyle(el.closest(backdrop)).backgroundColor);
              const alpha = surface[3] ?? 1;
              // The translucent contact panel overlays a gradient beginning at the body color.
              // Test both painted endpoints; the lower ratio bounds all positions on the gradient.
              const beds = backdrop === '.daybreak-contact-inner'
                ? [...getComputedStyle(el.closest('footer')).backgroundImage.matchAll(/rgba?\(.*?\)/g)].map(([color]) => channels(color))
                : [body];
              const a = luminance(front);
              return Math.min(...beds.map(bed => {
                const b = luminance(surface.slice(0, 3).map((component, i) => component * alpha + bed[i] * (1 - alpha)));
                return (Math.max(a,b) + .05) / (Math.min(a,b) + .05);
              }));
            }, backdrop);
            assert.ok(Number.isFinite(contrast) && contrast >= 4.5, `${selector} text contrast ${contrast.toFixed(2)}:1`);
          }
          assert.match(await page.locator('h1').evaluate(el => getComputedStyle(el).fontFamily), /Manrope/);
          const lines = await page.locator('h1').evaluate(el => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
          // Narrow mobile keeps the hero title at full size on at most three lines.
          assert.ok(lines <= (width <= 320 ? 3.1 : 2.1), `headline occupies ${lines.toFixed(1)} lines`);
          const featured = await page.locator('#projects .dv-find').evaluateAll(links => links.slice(0,4).map(link => link.getAttribute('href')));
          assert.deepEqual(featured, ['/projects/rae/','/projects/reengage/','/projects/sage/','/projects/wattmana/']);
          await page.locator('#projects').scrollIntoViewIfNeeded();
          await shot(page, `work-${width}-${colorScheme}`);
          await page.evaluate(() => scrollTo(0,0));
          await shot(page, `reading-${width}-${colorScheme}`, true);
        } finally { await page.close(); }
      }
    });
  }
  await check('reading path works without JavaScript', async () => {
    const context = await browser.newContext({javaScriptEnabled:false,reducedMotion:'reduce',viewport:{width:390,height:844}});
    try {
      const page = await context.newPage(); await page.goto(base);
      await page.getByRole('link',{name:'Explore projects',exact:true}).click();
      await page.locator('a[href="/projects/rae/"]').first().click();
      assert.equal(new URL(page.url()).pathname, '/projects/rae/');
      await page.getByRole('heading', {level:1,name:'Rae',exact:true}).waitFor();
      await page.getByRole('heading', {level:2,name:'My contribution',exact:true}).waitFor();
      await fit(page);
    } finally { await context.close(); }
  });
  for (const viewport of [{width:390,height:844},{width:768,height:1024},{width:1440,height:900},{width:844,height:390}]) {
    await check(`ocean, settings and project archive ${viewport.width}×${viewport.height}`, async () => {
      const touch = viewport.width <= 950;
      const page = await browser.newPage({viewport,hasTouch:touch,isMobile:touch,reducedMotion:'reduce'}), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      try {
        await page.goto(base + 'ocean.html');
        await page.waitForFunction(() => window.oceanArchive && window.oceanPlan && window.oceanProfile && window.oceanDiveSummary, null, {timeout:30000});
        await page.evaluate(() => document.fonts.ready);
        await fit(page); await shot(page, `surface-${viewport.width}`);
        // One hero on every width: two ways into the water, two links, the same words.
        assert.deepEqual(await heroControls(page), ['dive','guided-dive','plan-dive','Read the work']);
        assert.match(await page.locator('#guided-dive').innerText(), /^Guided dive\s*4 min$/);
        assert.equal(await page.locator('.hero .surface-copy h1').innerText().then(text => text.replace(/\s+/g,' ').trim()), 'Between dives, I build AI products.');
        await page.locator('#menu-toggle').click();
        await page.locator('#settings-menu').waitFor({state:'visible'});
        assert.equal(await page.locator('#menu-toggle').getAttribute('aria-expanded'),'true');
        await shot(page, `settings-${viewport.width}`);
        await page.keyboard.press('Escape');
        await page.locator('#settings-menu').waitFor({state:'hidden'});
        const compact = await page.evaluate(() => matchMedia('(max-width: 700px), (pointer: coarse) and (max-width: 950px) and (max-height: 500px)').matches);
        // Projects is in the masthead on every width (the hero's own Projects link is gone).
        await page.locator('.surface-nav a[href="#finds"]').click();
        await page.locator('#landmark-dialog[open]').waitFor();
        await fit(page, '#landmark-dialog');
        assert.equal(await page.evaluate(() => window.oceanArchive.current.section), 'projects');
        assert.ok(await page.locator('#landmark-dialog').evaluate(el =>
          Math.abs(el.clientWidth - innerWidth) <= 1 && Math.abs(el.clientHeight - innerHeight) <= 1),
          'the archive fills the viewport');
        // The portfolio sheet is read on the night palette: a deep blue ground with its section's light at the top.
        const sheetGround = await page.locator('#landmark-dialog').evaluate(el => getComputedStyle(el).backgroundImage);
        assert.match(sheetGround, /linear-gradient\(170deg, rgba\(16, 31, 64/, `the portfolio sheet should be on the night ground, got ${sheetGround.slice(0, 80)}`);
        await shot(page, `archive-${viewport.width}`);
        for (const section of ['about','experience','projects','resume']) {
          await page.evaluate(section => window.oceanArchive.open(section), section);
          assert.equal(await page.evaluate(() => window.oceanArchive.current.section),section);
          await fit(page, '#landmark-dialog');
          await fit(page, '#landmark-dialog .arc-page');
        }
        await page.evaluate(() => window.oceanArchive.open('projects','rae'));
        await fit(page, '#landmark-dialog .arc-page');
        await shot(page, `project-${viewport.width}`);
        await page.keyboard.press('Escape');
        await page.locator('#landmark-dialog').waitFor({state:'hidden'});
        await page.locator('#plan-dive').click();
        await page.locator('dialog[open]').waitFor();
        await shot(page, `sites-${viewport.width}`);
        await page.keyboard.press('Escape');
        await page.evaluate(() => dispatchEvent(new CustomEvent('oceandivelog', {detail:{
          number:1,started:Date.now()-140000,ended:Date.now(),time:134,maxDepth:18.4,averageDepth:9.2,
          profile:[[0,0],[40,9],[90,18.4],[134,0]],track:[[0,8],[-8,-6],[-12,-14],[4,-20]],
          sites:{about:{t:44,depth:9}},features:{},seen:{anthias:{t:50,depth:9,place:'The Anchor',fresh:true}},photos:[],safetyStop:false,found:2
        }})));
        // The dive log in small (surface-ending.js) stands in for the hero's button and opens the full log.
        if (compact) {
          assert.equal(await page.evaluate(() => oceanProfile.isOpen), false);
          await page.evaluate(() => oceanProfile.open());
        }
        await page.locator('.surface-ending [data-ending="log"]').waitFor({state:'visible'});
        await checkLedger(page, '.surface-ending-tiles', 4);
        await page.locator('.surface-ending [data-ending="log"]').click();
        await page.locator('#dive-summary[open]').waitFor();
        await checkLedger(page, '#dive-summary .ds-tiles', 6);
        await fit(page, '#dive-summary'); await shot(page, `dive-log-${viewport.width}`);
        await page.keyboard.press('Escape');
        await page.locator('#dive-summary').waitFor({state:'hidden'});
        await page.evaluate(() => window.oceanProfile.open());
        await page.locator('#diver-profile').waitFor({state:'visible'});
        await shot(page, `profile-card-${viewport.width}`);
        await page.keyboard.press('Escape');
        assert.deepEqual(errors,[]);
      } finally { await page.close(); }
    });
  }
  for (const viewport of [{width:1440,height:900}, {width:390,height:844,isMobile:true,hasTouch:true}]) {
    await check(`looking around the surface is one state with one way back, ${viewport.width}px`, async () => {
      const {width, height, ...device} = viewport, touch = Boolean(viewport.hasTouch);
      const page = await browser.newPage({viewport:{width,height}, ...device});
      const explored = value => page.waitForFunction(value => (document.body.dataset.explore === 'surface') === value, value, {timeout:10000});
      const shown = selector => page.locator(selector).evaluateAll(nodes => nodes.filter(node => node.getClientRects().length).length);
      try {
        await page.goto(base + 'ocean.html');
        await page.waitForFunction(() => window.oceanDiagnostics?.ready && window.oceanCoach && window.oceanShore, null, {timeout:120000});
        await page.evaluate(() => window.oceanCoach.reset());
        // At rest the surface's extras are one key: no tray, no pins on the islands, no hints, no status line.
        await page.locator('#explore-toggle').waitFor({state:'visible'});
        assert.equal(await page.locator('#explore-toggle').getAttribute('aria-expanded'), 'false');
        assert.equal((await page.locator('#explore-toggle').innerText()).trim(), 'Explore the surface');
        assert.equal(await shown('#coast-tray button, .landing, .scene-footer, #explore, #crosshair'), 0);
        assert.equal(await page.evaluate(() => window.oceanCoach.current), null);
        // A click or a tap on the water is not a wish to look around: the mouse stays free and the hero stays up.
        const water = [Math.round(width * .4), Math.round(height * .8)];
        if (touch) await page.touchscreen.tap(...water); else await page.mouse.click(...water);
        await page.waitForTimeout(400);
        assert.equal(await page.evaluate(() => Boolean(document.pointerLockElement)), false, 'a click on the water took the mouse');
        assert.equal(await page.evaluate(() => document.body.dataset.exploring), 'false', 'a click on the water dismissed the hero');
        assert.ok(await page.locator('.surface-copy').isVisible());
        // Explore the surface: the hero folds to Back to start, the tray and the coach line come up, the islands are named.
        if (touch) await page.locator('#explore-toggle').tap(); else await page.locator('#explore-toggle').click();
        await explored(true);
        assert.equal(await page.locator('#explore-toggle').getAttribute('aria-expanded'), 'true');
        assert.deepEqual(await heroControls(page), ['explore']);
        assert.equal((await page.locator('#explore').innerText()).trim(), 'Back to start');
        assert.deepEqual(await page.locator('#coast-tray button').evaluateAll(keys => keys.filter(key => key.getClientRects().length).map(key => key.querySelector('span').textContent)), ['Islands','Photo'], 'Photos waits for a first photo');
        assert.equal(await page.evaluate(() => window.oceanCoach.current), 'look');
        assert.match(await page.locator('#coach .coach-line').innerText(), /^Drag to look around/);
        assert.equal(await page.locator('#coach .coach-line').getAttribute('aria-live'), 'polite');
        for (const label of await page.locator('.landing').evaluateAll(pins => pins.filter(pin => pin.getClientRects().length).map(pin => pin.querySelector('span').firstChild.textContent)))
          assert.match(label, /^Step ashore · \S/);
        // The view turns without the mouse being taken: with the arrow keys, or a drag on the water.
        const yaw = () => page.evaluate(() => window.oceanControls.nav.yaw), before = await yaw();
        if (touch) {
          const client = await page.context().newCDPSession(page), point = (x, y) => ({x, y, id:1});
          await client.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[point(...water)]});
          for (let step = 1; step <= 8; step++) await client.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[point(water[0] - step * 14, water[1])]});
          await client.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
        } else {
          await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(1500); await page.keyboard.up('ArrowLeft');
        }
        await page.waitForFunction(from => Math.abs(window.oceanControls.nav.yaw - from) > .12, before, {timeout:10000});
        assert.equal(await page.evaluate(() => Boolean(document.pointerLockElement)), false);
        // Having looked, the first line retires for good; the next one is about the islands, once one is in view.
        await page.waitForFunction(() => window.oceanCoach.learned('look') && window.oceanCoach.current !== 'look', null, {timeout:10000});
        assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('ocean-coach'))), ['look']);
        // Escape is the same way back as Back to start, and gives the keyboard the key that reopens the tray.
        if (touch) await page.locator('#explore').tap(); else await page.keyboard.press('Escape');
        await explored(false);
        assert.deepEqual(await heroControls(page), ['dive','guided-dive','plan-dive','Read the work']);
        assert.equal(await page.locator('#settings-menu').isVisible(), false, 'Escape opened Settings instead of ending the look');
        assert.equal(await page.evaluate(() => document.activeElement.id), 'explore-toggle');
        assert.equal(await page.evaluate(() => window.oceanCoach.current), null);
        // A second visit does not repeat a line that was learned.
        if (touch) await page.locator('#explore-toggle').tap(); else await page.locator('#explore-toggle').click();
        await explored(true);
        assert.notEqual(await page.evaluate(() => window.oceanCoach.current), 'look');
        if (touch) await page.locator('#explore').tap(); else await page.locator('#explore').click();
        await explored(false);
        assert.ok(await page.locator('.surface-copy').isVisible());
      } finally { await page.close(); }
    });
  }
  await check('normal-motion sheets animate, settle, and dismiss from the keyboard', async () => {
    const page = await browser.newPage({reducedMotion:'no-preference'});
    try {
      await page.goto(base + 'ocean.html');
      await page.waitForFunction(() => window.oceanArchive);
      await page.locator('.surface-nav a[href="#finds"]').click();
      await page.locator('#landmark-dialog[open]').waitFor();
      assert.equal(await page.locator('#landmark-dialog').evaluate(el => getComputedStyle(el).animationName),'ui-sheet');
      await page.waitForTimeout(600);
      assert.equal(await page.locator('#landmark-dialog').evaluate(el => getComputedStyle(el).opacity),'1');
      await page.keyboard.press('Escape');
      await page.locator('#landmark-dialog').waitFor({state:'hidden'});
      await page.goto(base);
      await page.getByRole('link',{name:'Explore projects',exact:true}).click();
      assert.equal(new URL(page.url()).hash,'#projects');
    } finally { await page.close(); }
  });
  await check('reduced motion removes shared arrivals and keeps the title visible', async () => {
    const page = await browser.newPage({reducedMotion:'reduce'});
    try {
      await page.goto(base + 'ocean.html');
      await page.locator('.surface-copy h1').waitFor({state:'visible'});
      for (const selector of ['.surface-copy','.portfolio-actions','.portfolio-links']) {
        assert.equal(await page.locator(selector).evaluate(el => getComputedStyle(el).animationName),'none');
      }
      await page.goto(base);
      assert.equal(await page.locator('.shore-copy').evaluate(el => getComputedStyle(el).animationName),'none');
      assert.equal(await page.locator('.shore-motion.is-playing').count(),0);
    } finally { await page.close(); }
  });
} finally {
  await browser.close(); server.close();
  await fs.writeFile(path.join(out,'results.json'), JSON.stringify(results,null,2));
}
console.log(`${results.length - failures.length}/${results.length} UI checks passed; screenshots: ${out}`);
process.exitCode = failures.length ? 1 : 0;
