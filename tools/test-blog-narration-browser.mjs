import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {renderNarration} from './blog-narration.mjs';
import {launchBrowser} from './browser.mjs';

// Minimal synthetic silence is a test fixture, never published or presented as narration.
const rate = 16000, duration = 4;
const wav = Buffer.alloc(44 + rate * duration * 2);
wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
const script = await readFile(new URL('../design/four-directions/blog-narration.js', import.meta.url));
const css = await readFile(new URL('../design/four-directions/blog.css', import.meta.url));
let requests = 0, deny = false;
const server = createServer((request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  if (path === '/test.wav') {
    requests++;
    if (deny) return response.writeHead(503).end();
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '');
    if (range) {
      const start = Number(range[1]), end = range[2] ? Math.min(Number(range[2]), wav.length - 1) : wav.length - 1;
      return response.writeHead(206, {'Content-Type':'audio/wav','Content-Length':end-start+1,
        'Content-Range':`bytes ${start}-${end}/${wav.length}`, 'Accept-Ranges':'bytes'}).end(wav.subarray(start,end+1));
    }
    return response.writeHead(200, {'Content-Type':'audio/wav','Content-Length':wav.length,'Accept-Ranges':'bytes'}).end(wav);
  }
  if (path === '/player.js') return response.writeHead(200, {'Content-Type':'text/javascript'}).end(script);
  if (path === '/blog.css') return response.writeHead(200, {'Content-Type':'text/css'}).end(css);
  if (path === '/test') return response.writeHead(200, {'Content-Type':'text/html'}).end(
    '<!doctype html><html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/blog.css"><script type="module" src="/player.js"></script></head><body><main class="journal"><article><h1>Test article</h1>' +
    renderNarration({src:'/test.wav',duration}, x=>x) + '<p>Written article always available.</p></article></main></body></html>');
  response.writeHead(404).end();
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await launchBrowser({args:['--no-sandbox']});
try {
  for (const width of [320, 390, 1440]) {
    requests = 0; deny = false;
    const context = await browser.newContext({viewport:{width,height:780},hasTouch:width<600,isMobile:width<600});
    const page = await context.newPage();
    await page.goto(origin+'/test');
    const button = page.getByRole('button',{name:'Listen to this article'});
    await button.waitFor();
    assert.equal(await page.locator('audio').getAttribute('src'), null);
    assert.equal(requests, 0, 'No media requests before user action');
    assert.equal(await page.locator('audio').getAttribute('autoplay'), null);
    assert.ok((await button.boundingBox()).height >= 44, 'Touch target too small');
    await button.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('button',{name:'Pause'}).waitFor();
    assert.ok(requests > 0);
    await page.getByRole('button',{name:'Pause'}).click();
    await page.getByRole('button',{name:'Play',exact:true}).waitFor();
    assert.ok(await page.locator('audio').evaluate(audio=>audio.paused));
    const slider = page.getByRole('slider',{name:'Seek in article narration'});
    await slider.focus();
    await page.keyboard.press('End');
    assert.ok(await page.locator('audio').evaluate(audio=>audio.currentTime >= 3.9));
    await page.keyboard.press('Home');
    assert.ok(await page.locator('audio').evaluate(audio=>audio.currentTime < .1));
    await page.getByRole('combobox',{name:'Playback speed'}).selectOption('1.5');
    assert.equal(await page.locator('audio').evaluate(audio=>audio.playbackRate),1.5);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    await context.close();
    console.log('Accessible play/pause, keyboard seek, speed, no autoplay/prefetch:',width);
  }
  deny=true;
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(origin+'/test');
  await page.getByRole('button',{name:'Listen to this article'}).click();
  await page.getByRole('button',{name:'Retry narration'}).waitFor();
  assert.match(await page.getByRole('status').textContent(),/Narration unavailable/);
  assert.equal(await page.getByText('Written article always available.').count(),1);
  deny=false;
  await page.getByRole('button',{name:'Retry narration'}).click();
  await page.getByRole('button',{name:'Pause'}).waitFor();
  await context.close();
  console.log('Unavailable media retry and article fallback passed.');
} finally {
  await browser.close();
  await new Promise(done=>server.close(done));
}
