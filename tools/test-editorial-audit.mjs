// Run after npm run build. Optional BASELINE_DIST compares the same cold paths to a prior build.
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { launchBrowser } from './browser.mjs';

const types = {'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.webm':'video/webm','.mp4':'video/mp4'};
async function serve(directory) {
  const root = path.resolve(directory);
  const server = http.createServer(async (req, res) => {
    let file = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://local').pathname));
    if (file !== root && !file.startsWith(root + path.sep)) return res.writeHead(403).end();
    try {
      if ((await fs.stat(file)).isDirectory()) file = path.join(file, 'index.html');
      res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream','Cache-Control':'no-store'}).end(await fs.readFile(file));
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {server, base: `http://127.0.0.1:${server.address().port}/`};
}

const current = await serve('dist');
const baseline = process.env.BASELINE_DIST ? await serve(process.env.BASELINE_DIST) : null;
const browser = await launchBrowser({args:['--enable-unsafe-swiftshader']});
const captures = process.env.EDITORIAL_CAPTURES;
if (captures) await fs.mkdir(captures, {recursive:true});
async function local(page) {
  await page.route('**/*', route => /^https?:\/\/127\.0\.0\.1:\d+\//.test(route.request().url()) ? route.continue() : route.abort());
}
const fit = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const links = page => page.locator('#projects .dv-find');
try {
  if (!process.env.EDITORIAL_BENCH_ONLY) {
    for (const [width, height] of [[320,568], [390,844], [768,1024], [844,390], [1440,900]]) {
      const page = await browser.newPage({viewport:{width,height},javaScriptEnabled:false,reducedMotion:'reduce'});
      await local(page); assert.equal((await page.goto(current.base)).status(), 200);
      await page.evaluate(() => document.fonts.ready);
      assert.equal(page.url(), current.base, 'normal home must not auto-navigate');
      assert.deepEqual(await links(page).evaluateAll(items => items.slice(0,4).map(el => el.getAttribute('href'))),
        ['/projects/rae/','/projects/reengage/','/projects/sage/','/projects/wattmana/']);
      assert.deepEqual(await page.locator('#main > .daybreak-reading section[id], footer#contact').evaluateAll(items => items.map(el => el.id)), ['about','projects','experience','contact']);
      assert.equal(await page.locator('#projects .dv-find-line').count(), 6);
      assert.ok(await fit(page));
      assert.equal(await page.getByRole('link',{name:'Dive the reef portfolio',exact:true}).getAttribute('href'),'/ocean.html');
      assert.equal(await page.getByRole('link',{name:/highlights|short dive/i}).count(),0);
      assert.equal(await page.locator('.shore-image').getAttribute('fetchpriority'),'high');
      if (captures) await page.screenshot({path:path.join(captures,`reading-${width}x${height}.png`)});
      if (width === 320 || width === 390 || width === 1440) {
        await links(page).first().click();
        await page.waitForURL('**/projects/rae/');
        await page.locator('#case-evidence').waitFor();
        await page.waitForLoadState('load');
        await page.evaluate(() => document.fonts.ready);
        assert.ok(await fit(page), `case overflows at ${width}×${height}`);
        const positions = await page.evaluate(() => [...document.querySelectorAll('#case-evidence,.case-gallery,.dv-project-links')].map(el => Math.round(el.getBoundingClientRect().top)));
        assert.equal(positions.length,3);
        assert.ok(await page.locator('.dv-project-links').evaluate(el=>el.parentElement.matches('header')),'CTA group directly in intro');
        assert.ok(positions[0] < positions[1] && positions[1] < positions[2], `links must precede notes and gallery: ${positions}`);
        assert.ok((await page.locator('.case-gallery figure:first-child a').getAttribute('href')).endsWith('rae-platform.png'), 'Original image remains available');
        if (captures) await page.screenshot({path:path.join(captures,`case-${width}x${height}.png`)});
        console.log('CASE e.g. Rae ' + width, positions);
      }
      await page.close();
    }
    for (const [os, playing] of [['no-preference', true], ['reduce', false]]) {
      const page = await browser.newPage({viewport:{width:390,height:844},reducedMotion:os});
      await local(page);
      await page.goto(current.base);
      if (playing) {
        const motion = page.locator('.shore-motion');
        await page.waitForFunction(() => Number(document.querySelector('.shore-motion').dataset.motionTime) > .1);
        await page.evaluate(() => {
          Object.defineProperty(document,'hidden',{configurable:true,value:true});
          document.dispatchEvent(new Event('visibilitychange'));
        });
        const time = await motion.getAttribute('data-motion-time');
        await page.waitForTimeout(200);
        assert.equal(await motion.getAttribute('data-motion-time'), time);
      } else {
        assert.equal(await page.locator('.shore-motion.is-playing').count(),0);
        assert.equal(await page.locator('[data-camera-motion]').count(),0);
      }
      await page.close();
    }
    console.log('PASS ambient motion, hidden-tab pause, and OS motion preference');

    // Simulate the SDK arriving after scrolling. Stop all external requests and use a fake transport.
    const reading = await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
    await local(reading);
    await reading.addInitScript(() => {
      window.auditEvents = [];
      window.requestIdleCallback = callback => { window.auditLoad = callback; return 1; };
    });
    await reading.route('**/vendor/posthog.js', route => route.fulfill({contentType:'text/javascript',body:
      'export default {init(token,options){options.loaded({capture(n,p){window.auditEvents.push([n,p])},opt_in_capturing(){},opt_out_capturing(){}})}};'}));
    // The built service config can be unset in local tests, so supply a dummy project to the stub only.
    await reading.route('**/services-config.js', route => route.fulfill({contentType:'text/javascript',body:
      'export const services={posthogToken:"phc_fake_audit_only",posthogHost:"https://invalid.example"};'}));
    await reading.goto(current.base);
    await reading.waitForFunction(() => typeof window.auditLoad === 'function');
    await reading.evaluate(async () => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      for (const selector of ['a[download][href$=".pdf"]','a[href^="mailto:"]']) {
        const link = document.querySelector(selector);
        const prevent = event => event.preventDefault();
        link.addEventListener('click',prevent,{once:true});
        link.click();
      }
      window.auditLoad();
    });
    await reading.waitForFunction(() => window.auditEvents.some(([name]) => name === 'resume_clicked'));
    const names = await reading.evaluate(() => window.auditEvents.map(([name]) => name));
    assert.ok(names.includes('contact_clicked'));
    assert.ok(names.includes('reading_section_reached'));
    console.log('PASS exact built fast-scroll résumé/contact regression');
    await reading.goto(current.base + 'projects/rae/');
    await reading.waitForFunction(() => typeof window.auditLoad === 'function');
    await reading.evaluate(async () => {
      for (const link of document.querySelectorAll('.dv-project-links a[data-project-link]')) {
        link.addEventListener('click', event => event.preventDefault(), {once:true});
        link.click();
      }
      window.auditLoad();
    });
    await reading.waitForFunction(() => window.auditEvents.filter(([name]) => name === 'project_link_clicked').length === 2);
    assert.deepEqual(await reading.evaluate(() => window.auditEvents.filter(([name]) => name === 'project_link_clicked').map(([, p]) => p.link_position)), ['links','links']);
    console.log('PASS built case links retain attribution');
    await reading.close();

    // Check matching OS, explicit overrides, and runtime changes when there is no override.
    for (const [suffix, os, expected] of [['', 'reduce', true], ['?motion=full', 'reduce', false], ['?motion=reduced','no-preference',true]]) {
      const page = await browser.newPage({viewport:{width:960,height:600},deviceScaleFactor:.6,reducedMotion:os});
      await local(page); await page.goto(current.base + 'ocean.html' + suffix);
      await page.waitForFunction(() => window.oceanDiagnostics?.ready, null, {timeout:90000});
      assert.equal(await page.evaluate(() => window.oceanDiagnostics.reducedMotion), expected);
      assert.equal(await page.evaluate(() => window.oceanDiagnostics.paused), expected);
      await page.emulateMedia({reducedMotion:os === 'reduce' ? 'no-preference' : 'reduce'});
      await page.waitForFunction(want => window.oceanDiagnostics.reducedMotion === want, suffix ? expected : !expected);
      await page.close();
    }
    console.log('PASS world OS motion defaults, runtime updates and explicit overrides');
  }

  if (baseline) {
    const profiles = [{width:390,height:844,deviceScaleFactor:2},{width:1440,height:900,deviceScaleFactor:1}];
    for (const {width,height,deviceScaleFactor} of profiles) for (const route of ['','projects/rae/']) {
      for (const {name, base} of [{name:'prior',base:baseline.base},{name:'new',base:current.base}]) {
        const trials = [];
        for (let i=0;i<3;i++) {
          const page = await browser.newPage({viewport:{width,height},deviceScaleFactor,reducedMotion:'reduce',colorScheme:'light'});
          await local(page);
          const cdp = await page.context().newCDPSession(page);
          await cdp.send('Network.enable');
          await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:100,downloadThroughput:160000,uploadThroughput:80000});
          await page.goto(base + route,{waitUntil:'load'});
          const stats = await page.evaluate(async () => {
            const image = document.querySelector('.shore-image,.dv-porthole-glass img,.case-gallery img');
            await image.decode();
            const images = performance.getEntriesByType('resource').filter(entry => entry.initiatorType === 'img' && entry.decodedBodySize);
            const chosen = images.find(entry => entry.name === image.currentSrc);
            return {bodyBytes:images.reduce((n, entry) => n+entry.decodedBodySize,0), imageBytes:chosen?.decodedBodySize, imageEndMs:Math.round(chosen?.responseEnd ?? 0), image:new URL(image.currentSrc).pathname};
          });
          trials.push(stats); await page.close();
        }
        console.log(JSON.stringify({width,route,name,trials}));
      }
    }
  }
} finally {
  await browser.close(); current.server.close(); baseline?.server.close();
}
