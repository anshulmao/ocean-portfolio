import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {webkit} from 'playwright';
import {launchBrowser} from './browser.mjs';

// Exercise the built public entry with a local streaming endpoint. Nothing reaches production.
const root = path.resolve('dist');
const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css',
  '.woff2':'font/woff2', '.webp':'image/webp', '.jpg':'image/jpeg', '.png':'image/png',
  '.svg':'image/svg+xml', '.mp4':'video/mp4', '.webm':'video/webm'};
const requests = [];
const waiters = [];
const nextRequest = () => requests.length ? Promise.resolve(requests.shift()) : new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('Timed out waiting for the local FAQ request')), 10000);
  waiters.push(item => { clearTimeout(timer); resolve(item); });
});
const server = http.createServer(async (req, res) => {
  if (req.url === '/api/ask' && req.method === 'POST') {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const item = {request: JSON.parse(raw), response: res};
    if (waiters.length) waiters.shift()(item); else requests.push(item);
    return;
  }
  const file = path.resolve(root, '.' + new URL(req.url, 'http://local').pathname);
  if (file !== root && !file.startsWith(root + path.sep)) return res.writeHead(403).end();
  try {
    const target = (await fs.stat(file)).isDirectory() ? path.join(file, 'index.html') : file;
    res.writeHead(200, {'Content-Type': types[path.extname(target)] || 'application/octet-stream'}).end(await fs.readFile(target));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const useWebKit = process.env.FAQ_BROWSER === 'webkit';
const baseline = process.env.FAQ_EXPECT_ORIGINAL === '1';
const shots = process.env.FAQ_LOADING_SHOTS;
if (shots) await fs.mkdir(shots, {recursive:true});
let browser;
const send = (response, event) => response.write(JSON.stringify(event) + '\n');

async function flat(button) {
  const style = await button.evaluate(node => {
    const css = getComputedStyle(node);
    return {background:css.backgroundColor, image:css.backgroundImage, shadow:css.boxShadow,
      border:css.borderTopWidth, width:parseFloat(css.width), height:parseFloat(css.height)};
  });
  assert.equal(style.background, 'rgba(0, 0, 0, 0)', 'flat transparent FAQ control');
  assert.equal(style.image, 'none', 'no metallic gradient');
  assert.equal(style.shadow, 'none', 'no metallic bevel');
  assert.equal(style.border, '0px', 'no outer button ring');
  assert.ok(style.width >= 44 && style.height >= 44, '44px hit target');
}
async function loading(faq, stop) {
  await stop.waitFor();
  assert.equal(await faq.locator('form button').count(), 1, 'one inline button');
  const geometry = await faq.evaluate(node => {
    const action = node.querySelector('form button');
    const icon = action.querySelector('.lucide-square');
    const ring = node.querySelector('form svg[viewBox="0 0 40 40"]');
    const row = node.querySelector('.faq-ai-row');
    const rect = el => {
      const b = el.getBoundingClientRect();
      return {x:b.x + b.width / 2, y:b.y + b.height / 2, left:b.left, right:b.right, top:b.top, bottom:b.bottom};
    };
    const button = rect(action);
    return {button, icon:rect(icon), ring:rect(ring), row:rect(row),
      width:parseFloat(getComputedStyle(ring).width),
      parent:ring.parentElement === action,
      hidden:ring.getAttribute('aria-hidden'),
      pointer:getComputedStyle(ring).pointerEvents,
      actionPaint:getComputedStyle(action).backgroundImage,
      actionShadow:getComputedStyle(action).boxShadow,
      arrowCount:action.querySelectorAll('.lucide-arrow-right').length,
      centeredChevron:rect(node.closest('.daybreak-accordion').querySelector('summary svg')).x,
      hit:document.elementFromPoint(button.x, button.y)?.closest('button') === action};
  });
  if (baseline) {
    assert.match(geometry.actionPaint, /gradient/, 'original stop became metallic');
    assert.ok(Math.abs(geometry.ring.x - geometry.button.x) > 2 || Math.abs(geometry.ring.y - geometry.button.y) > 2,
      'original progress ring is offset');
    console.log('Original loading overlap:', JSON.stringify(geometry));
    return;
  }
  await flat(stop);
  assert.equal(geometry.parent, true, 'progress ring is inside the stop target');
  assert.equal(geometry.arrowCount, 0, 'no concurrent send arrow');
  assert.equal(geometry.hidden, 'true');
  assert.equal(geometry.pointer, 'none');
  for (const part of [geometry.icon, geometry.ring]) {
    assert.ok(Math.abs(part.x - geometry.button.x) < 1, 'horizontal center');
    assert.ok(Math.abs(part.y - geometry.button.y) < 1, 'vertical center');
  }
  assert.ok(Math.abs(geometry.centeredChevron - geometry.button.x) < 1, 'keeps accordion icon alignment');
  // A rotating square SVG has a larger transformed bounding box, but its circular path stays inside its nominal width.
  assert.ok(geometry.button.x + geometry.width / 2 <= geometry.row.right + 1, 'visible ring stays inside row');
  assert.ok(geometry.button.y - geometry.width / 2 >= geometry.row.top - 1 &&
    geometry.button.y + geometry.width / 2 <= geometry.row.bottom + 1, 'ring stays inside vertical row');
  assert.equal(geometry.hit, true, 'center remains tappable, no overlay intercepts it');
  assert.equal(await faq.getByRole('button', {name:'Reset', exact:true}).count(), 0);
}
try {
  browser = useWebKit ? await webkit.launch() : await launchBrowser();
  const scenarios = baseline ? [[390, 'day', 'no-preference']] : [
    [320, 'day', 'no-preference'], [320, 'night', 'no-preference'],
    [390, 'day', 'no-preference'], [390, 'night', 'no-preference'],
    [390, 'night', 'reduce'],
  ];
  for (const [width, theme, reducedMotion] of scenarios) {
    const context = await browser.newContext({
      viewport:{width, height:844}, isMobile:true, hasTouch:true, deviceScaleFactor:2, reducedMotion,
    });
    // Real built site and local mocks only. No analytics/provider requests.
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const page = await context.newPage();
    page.on('pageerror', error => console.log('Local page error:', error.message));
    assert.equal((await page.goto(origin + '/', {waitUntil:'domcontentloaded'})).status(), 200);
    // Day is the unmarked default until the switch is used. The switch's accessible state
    // is the source of truth, not the optional body data attribute.
    const switcher = page.getByRole('switch', {name:'Night sky'});
    await switcher.waitFor({state:'visible'});
    if ((await switcher.getAttribute('aria-checked') === 'true') !== (theme === 'night')) {
      await switcher.tap();
      await page.waitForFunction(expected => document.body.dataset.daybreakSky === expected, theme);
    }
    assert.equal(await switcher.getAttribute('aria-checked'), String(theme === 'night'));
    const faq = page.locator('[data-faq-ai]');
    await faq.scrollIntoViewIfNeeded();
    await faq.locator('.faq-ai-row').waitFor();
    await page.evaluate(() => document.fonts.ready);
    const input = faq.getByRole('textbox', {name:'Question about Anshul'});
    const stop = faq.getByRole('button', {name:'Stop generating'});
    const retry = faq.getByRole('button', {name:'Retry question'});
    const sendButton = faq.getByRole('button', {name:'Send question'});
    const ring = faq.locator('[data-slot="prompt-input-progress"]');
    const name = width + '-' + theme + '-' + reducedMotion;
    await flat(sendButton);
    await input.fill('Test');
    await sendButton.tap();
    const first = await nextRequest();
    assert.deepEqual(first.request, {question:'Test',previous:[]});
    await faq.getByText('Reading Anshul’s experience…', {exact:true}).waitFor();
    await page.waitForTimeout(350);
    await loading(faq, stop);
    if (shots) await faq.screenshot({path:path.join(shots, (baseline ? 'original-' : 'loading-') + name + '.png')});
    if (baseline) {
      first.response.end();
      await context.close();
      continue;
    }
    assert.equal(await input.getAttribute('readonly'), '');
    if (width === 320 && theme === 'day') {
      await stop.focus();
      await stop.press('Enter');
    } else await stop.tap();
    await faq.getByText('Answer stopped.', {exact:true}).waitFor();
    if (!first.response.destroyed) first.response.end();
    assert.equal(await ring.count(), 0);
    await flat(retry);
    assert.equal(await faq.getByRole('button', {name:'Reset', exact:true}).count(), 1);

    await retry.tap();
    const second = await nextRequest();
    assert.deepEqual(second.request, {question:'Test',previous:[]});
    second.response.writeHead(200, {'Content-Type':'application/x-ndjson', 'Cache-Control':'no-store'});
    send(second.response, {type:'delta', text:'Synthetic stream.'});
    await faq.getByText('Synthetic stream.', {exact:true}).waitFor();
    await loading(faq, stop);
    if (shots) await faq.screenshot({path:path.join(shots, 'streaming-' + name + '.png')});
    send(second.response, {type:'complete', id:'690fabcf-b70e-4378-9bc4-1c956bc00728', sources:[]});
    second.response.end();
    await faq.getByRole('button', {name:'Copy response'}).waitFor();
    assert.equal(await ring.count(), 0);
    assert.equal(await stop.count(), 0);
    await flat(sendButton);
    await faq.getByRole('button', {name:'Reset', exact:true}).tap();
    assert.equal(await input.inputValue(), '');

    await input.fill('Test');
    await sendButton.tap();
    const third = await nextRequest();
    third.response.writeHead(503, {'Content-Type':'application/json'}).end(JSON.stringify({error:'Mocked temporary failure.'}));
    await faq.locator('.faq-ai-error').waitFor();
    assert.equal(await faq.locator('.faq-ai-error').textContent(), 'Mocked temporary failure.');
    assert.equal(await faq.getByRole('status').textContent(), 'Mocked temporary failure.');
    await flat(retry);
    assert.equal(await ring.count(), 0);
    assert.equal(await faq.getByRole('link', {name:'projects', exact:true}).getAttribute('href'), '#projects');
    assert.equal(await faq.getByRole('link', {name:'experience', exact:true}).getAttribute('href'), '#experience');
    assert.equal(await faq.getByRole('button', {name:'Reset', exact:true}).count(), 1);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no horizontal overflow');
    console.log('FAQ loading/streaming/cancel/retry/fallback passed:', useWebKit ? 'WebKit' : 'Chromium', name);
    await context.close();
  }
} finally {
  await browser?.close();
  server.closeAllConnections();
  server.close();
}
