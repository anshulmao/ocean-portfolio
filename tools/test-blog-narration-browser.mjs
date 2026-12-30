import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {renderNarration} from './blog-narration.mjs';
import {launchBrowser} from './browser.mjs';

// Minimal synthetic silence is a test fixture, never published or presented as narration.
const rate = 16000, duration = 4;
function fixture(seconds) {
const wav = Buffer.alloc(44 + rate * seconds * 2);
wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
return wav;
}
const sources = new Map([['/test.wav',fixture(4)],['/other.wav',fixture(6)]]);
const script = await readFile(new URL('../design/four-directions/blog-narration.js', import.meta.url));
const css = await readFile(new URL('../design/four-directions/blog.css', import.meta.url));
let requests = 0, otherRequests = 0, deny = false;
const server = createServer((request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  if (sources.has(path)) {
    const wav = sources.get(path);
    requests++; if (path === '/other.wav') otherRequests++;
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
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/blog.css"><style>:root {--ink:#15353f;--ui-control:#dceaf0;--ui-control-base:linear-gradient(#edf8fa,#c6dce2);--ui-control-ink:#15353f;--ui-control-edge:#8ea8af;--ui-font:system-ui;--control-line:#9ebac3;--ui-control-drop:#00132333;}[data-theme=night] {--ink:#e5f7fb;--ui-control:#17333e;--ui-control-base:linear-gradient(#35505b,#17333e);--ui-control-ink:#e5f7fb;--ui-control-edge:#6a8993;--control-line:#6a8993;}</style><script type="module" src="/player.js"></script></head><body><main class="journal"><article><h1>Test article</h1>' +
    renderNarration({defaultVoice:'paul',tracks:[{voice:'paul',src:'/test.wav',duration},{voice:'jane',src:'/other.wav',duration:6}]}, x=>x) + '<p>Written article always available.</p></article></main></body></html>');
  response.writeHead(404).end();
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await launchBrowser({args:['--no-sandbox']});
try {
  for (const width of [320, 390, 1440]) {
    requests = 0; otherRequests = 0; deny = false;
    const context = await browser.newContext({viewport:{width,height:780},hasTouch:width<600,isMobile:width<600});
    const page = await context.newPage();
    await page.goto(origin+'/test');
    const button = page.getByRole('button',{name:'Listen to this article'});
    await button.waitFor();
    assert.equal(await page.locator('audio').getAttribute('src'), null);
    assert.equal(requests, 0, 'No media requests before user action');
    assert.equal(await page.locator('audio').getAttribute('autoplay'), null);
    assert.ok((await button.boundingBox()).height >= 44, 'Touch target too small');
    assert.equal(await button.getAttribute('aria-expanded'),'false');
    assert.equal(await page.getByRole('button',{name:/^Narration voice:/}).count(),0);
    assert.equal(await page.getByRole('button',{name:/^Playback speed:/}).count(),0);
    assert.equal(await page.getByRole('slider',{name:'Seek in article narration'}).count(),0);
    const collapsed = await page.locator('[data-narration]').evaluate(el=>({button:el.querySelector('button').getBoundingClientRect().width,height:el.getBoundingClientRect().height}));
    await page.evaluate(()=>{
      const player=document.querySelector('[data-narration]'),button=player.querySelector('button'),progress=player.querySelector('.narration-controls');
      window.__originalNarrationButton=button;
      window.__narrationMotion=[];
      const menus = [...player.querySelectorAll('.narration-menu-trigger')];
      const sample=()=>window.__narrationMotion.push({
        width:button.getBoundingClientRect().width,height:progress.getBoundingClientRect().height,body:document.documentElement.scrollWidth,
        labelsFit:menus.every(menu=>Number(getComputedStyle(menu.parentElement).opacity)===0 || menu.scrollWidth<=menu.clientWidth+1),
      });
      sample();
      // This test listener is added after the real click handler. Scrub the
      // actual CSS transitions, independent of headless audio decoder frame latency.
      button.addEventListener('click',()=>{
        player.getBoundingClientRect();
        const animations=player.getAnimations({subtree:true});
        for(const animation of animations) animation.pause();
        for(const t of [40,80,120,160,200,240,280,320]) {
          for(const animation of animations) animation.currentTime=Math.min(t,animation.effect.getComputedTiming().endTime);
          sample();
        }
        for(const animation of animations) animation.finish();
      },{once:true});
    });
    await button.focus();
    await page.keyboard.press('Enter');
    await page.locator('[data-narration][data-expanded="true"]').waitFor();
    assert.ok(await page.evaluate(()=>document.querySelector('[data-narration-play]')===window.__originalNarrationButton && document.activeElement===window.__originalNarrationButton),'Same focused DOM button survives morph');
    const transition = await page.locator('[data-narration-play]').evaluate(el=>getComputedStyle(el).transitionDuration);
    assert.match(transition,/0.32s/);
    await page.getByRole('button',{name:'Pause article narration'}).waitFor();
    await page.waitForTimeout(360);
    const expanded = await page.locator('[data-narration]').evaluate(el=>({button:el.querySelector('button').getBoundingClientRect().width,height:el.getBoundingClientRect().height}));
    assert.ok(expanded.button<collapsed.button-30,'Entry pill shrinks into transport button');
    assert.ok(expanded.height>collapsed.height+30,'Controls expand the player');
    const motion=await page.evaluate(()=>window.__narrationMotion);
    assert.ok(new Set(motion.map(frame=>Math.round(frame.width))).size>3,'The actual pill interpolates through multiple widths');
    assert.ok(new Set(motion.map(frame=>Math.round(frame.height))).size>3,'Progress area interpolates through multiple heights');
    assert.ok(motion.every(frame=>frame.labelsFit),'Voice and speed labels fit as soon as their controls appear');
    assert.ok(motion.every(frame=>frame.body<=width+1),'No viewport overflow even during the morph');
    assert.equal(await page.locator('[data-narration-play]').getAttribute('aria-expanded'),'true');
    const row = await page.locator('.narration-top').evaluate(el => [...el.querySelectorAll('button')].map(control=>({top:control.getBoundingClientRect().top,height:control.getBoundingClientRect().height,left:control.getBoundingClientRect().left,right:control.getBoundingClientRect().right})));
    assert.equal(new Set(row.map(control=>Math.round(control.top))).size,1,'Player controls on the same row');
    assert.ok(row.every(control=>control.height>=44),'Every control meets touch target');
    assert.ok(row.every((item,i)=>i===0||item.left>=row[i-1].right-1),'No overlapping controls');
    const geometry = await page.locator('.narration-menu-trigger').evaluateAll(els => els.map(el => {
      const rect = el.getBoundingClientRect(), label = el.querySelector('[data-menu-value]').getBoundingClientRect(), chevron = el.querySelector('svg').getBoundingClientRect();
      return {width:rect.width, labelHeight:Math.abs((label.top+label.bottom-rect.top-rect.bottom)/2), chevronHeight:Math.abs((chevron.top+chevron.bottom-rect.top-rect.bottom)/2)};
    }));
    assert.ok(geometry[0].width<=60, 'Voice field is compact');
    assert.ok(geometry.every(g=>g.labelHeight<2&&g.chevronHeight<2),'Labels and chevrons vertically centered');
    await page.evaluate(()=>{document.documentElement.dataset.theme='night';});
    await page.getByRole('button',{name:/^Narration voice:/}).click();
    const night = await page.getByRole('listbox',{name:'Narration voice'}).evaluate(el=>getComputedStyle(el).backgroundColor);
    assert.equal(night,'rgb(23, 51, 62)');
    await page.keyboard.press('Escape');
    await page.evaluate(()=>{delete document.documentElement.dataset.theme;});

    assert.ok(requests > 0);
    // Choose a new voice while audio is playing; this must pause and clear
    // the prior source without fetching the new track or losing the speed.
    const speedTrigger = page.getByRole('button',{name:/^Playback speed:/});
    await speedTrigger.click();
    const speedList = page.getByRole('listbox',{name:'Playback speed'});
    await speedList.waitFor();
    assert.equal(await speedTrigger.getAttribute('aria-expanded'),'true');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.equal(await speedTrigger.getAttribute('aria-label'),'Playback speed: 1.5×');
    assert.equal(await speedList.count(),0);
    assert.equal(await speedTrigger.evaluate(el=>el===document.activeElement),true);
    assert.equal(await page.locator('audio').evaluate(audio=>audio.playbackRate),1.5);
    const select = page.getByRole('button',{name:/^Narration voice:/});
    assert.equal(await select.getAttribute('aria-label'),'Narration voice: Male');
    await select.click();
    const voiceList = page.getByRole('listbox',{name:'Narration voice'});
    await voiceList.waitFor();
    assert.deepEqual(await voiceList.getByRole('option').allTextContents(),['F','M']);
    assert.equal(await voiceList.getByRole('option',{name:'Male',exact:true}).getAttribute('aria-selected'),'true');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Escape');
    assert.equal(await voiceList.count(),0);
    assert.equal(await select.getAttribute('aria-label'),'Narration voice: Male');
    await select.click();
    await voiceList.getByRole('option',{name:'Female',exact:true}).click();
    assert.equal(await select.getAttribute('aria-label'),'Narration voice: Female');
    assert.equal(await voiceList.count(),0);
    await page.getByRole('button',{name:'Play article narration'}).waitFor();
    assert.equal(otherRequests,0,'Selected voice must remain unfetched until play');
    assert.equal(await page.locator('audio').getAttribute('src'),null);
    assert.ok(await page.locator('audio').evaluate(audio=>audio.paused));
    assert.equal(await page.locator('[data-narration-duration]').textContent(),'0:06');
    assert.equal(await speedTrigger.getAttribute('aria-label'),'Playback speed: 1.5×');
    await page.getByRole('button',{name:'Play article narration'}).click();
    await page.getByRole('button',{name:'Pause article narration'}).waitFor();
    assert.ok(otherRequests>0);
    assert.equal(await page.locator('audio').evaluate(audio=>audio.duration),6);
    assert.equal(await page.locator('audio').evaluate(audio=>audio.playbackRate),1.5);
    // Linux WebKit can resume a range seek without another playing event.
    // Exercise that event order while the native audio fixture is playing.
    const resumed = await page.locator('audio').evaluate(audio=>{
      const player=audio.closest('[data-narration]');
      audio.dispatchEvent(new Event('waiting'));
      const loading=player.dataset.state;
      audio.dispatchEvent(new Event('timeupdate'));
      return {loading,recovered:player.dataset.state,paused:audio.paused};
    });
    assert.deepEqual(resumed,{loading:'loading',recovered:'playing',paused:false},'Buffered audio restores Pause from timeupdate without an additional playing event');
    await page.getByRole('button',{name:'Pause article narration'}).click();
    assert.ok(await page.locator('audio').evaluate(audio=>audio.paused));
    const slider = page.getByRole('slider',{name:'Seek in article narration'});
    await slider.focus();
    // Keyboard changes stay away from the exact end of a 6-second fixture
    // to avoid an unrelated platform-specific ended event on paused audio.
    for(let step=0;step<10;step++) await page.keyboard.press('ArrowRight');
    await page.waitForFunction(()=>document.querySelector('audio').currentTime>.5);
    await page.keyboard.press('Home');
    await page.waitForFunction(()=>document.querySelector('audio').currentTime<.2);
    await select.click();
    await voiceList.waitFor();
    await page.getByRole('heading',{name:'Test article'}).click();
    assert.equal(await voiceList.count(),0,'Outside click dismisses listbox');
    await select.focus();
    await page.keyboard.press('ArrowDown');
    await voiceList.waitFor();
    await page.keyboard.press('End');
    await page.keyboard.press('Space');
    assert.equal(await select.getAttribute('aria-label'),'Narration voice: Male');
    assert.equal(await page.locator('audio').getAttribute('src'),null);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    await context.close();
    console.log('Accessible play/pause, keyboard seek, speed, no autoplay/prefetch:',width);
  }
  const reduced = await browser.newContext({viewport:{width:320,height:780},reducedMotion:'reduce'});
  const reducedPage=await reduced.newPage();
  await reducedPage.goto(origin+'/test');
  const reducedButton=reducedPage.getByRole('button',{name:'Listen to this article'});
  await reducedButton.waitFor();
  assert.equal(await reducedButton.evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
  await reducedButton.click();
  await reducedPage.getByRole('button',{name:/^Narration voice:/}).waitFor();
  assert.equal(await reducedPage.locator('[data-narration-play]').getAttribute('aria-expanded'),'true');
  await reduced.close();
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
  await page.getByRole('button',{name:'Pause article narration'}).waitFor();
  await context.close();
  console.log('Unavailable media retry and article fallback passed.');
} finally {
  await browser.close();
  await new Promise(done=>server.close(done));
}
