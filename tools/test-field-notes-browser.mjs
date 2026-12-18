import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import {launchBrowser} from './browser.mjs';

const root = path.resolve('dist');
const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.webp':'image/webp'};
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost'), name = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
  const file = path.resolve(root, '.' + decodeURIComponent(name));
  if (!file.startsWith(root + path.sep)) return res.writeHead(404).end();
  try { res.writeHead(200, {'Content-Type':mime[path.extname(file)] || 'application/octet-stream'}).end(await fs.readFile(file)); }
  catch { res.destroy(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await launchBrowser();
const geometry = page => page.evaluate(() => {
  const links = [...document.querySelectorAll('.dv-tabs a')].map(el => el.getBoundingClientRect());
  return {width:innerWidth, scroll:document.documentElement.scrollWidth, overlaps:links.some((a, i) => links.slice(i + 1).some(b => a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y))};
});
try {
  for (const viewport of [{width:320,height:640}, {width:768,height:1024}, {width:1440,height:900}]) {
    const page = await browser.newPage({viewport, javaScriptEnabled:false, reducedMotion:'reduce'});
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await page.goto(origin + '/');
    const writing = page.getByRole('link', {name:'Writing',exact:true});
    await writing.focus(); await writing.press('Enter');
    await page.getByRole('heading', {name:'Field Notes',exact:true}).waitFor();
    let bounds = await geometry(page);
    assert.equal(bounds.scroll, bounds.width, 'blog index overflows');
    assert.equal(bounds.overlaps, false, 'navigation links overlap');
    assert.ok(await page.locator('.fn-card').count() >= 2);
    await page.getByRole('link', {name:/OpenClaw for Three Weeks/}).click();
    await page.getByRole('heading', {name:/OpenClaw for Three Weeks/}).waitFor();
    assert.match(await page.getByRole('link', {name:/Read the original/}).getAttribute('href'), /^https:\/\/www\.linkedin\.com\/pulse\//);
    bounds = await geometry(page);
    assert.equal(bounds.scroll, bounds.width, 'article overflows');
    await page.getByRole('link', {name:/All Field Notes/}).click();
    await page.getByRole('link', {name:/Building Sage/}).click();
    assert.match(await page.getByRole('link', {name:/Read the original/}).getAttribute('href'), /^https:\/\/www\.linkedin\.com\/posts\//);
    assert.equal(await page.getByRole('link',{name:/View the Sage project/}).getAttribute('href'), '../../projects/sage/index.html');
    console.log(`PASS ${viewport.width}px: no-JS navigation, note routes, source links, no overflow`);
    await page.close();
  }
} finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
