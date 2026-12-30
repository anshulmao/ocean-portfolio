import assert from 'node:assert/strict';
import {mkdir, readFile, stat} from 'node:fs/promises';
import {createServer} from 'node:http';
import {extname, resolve, sep} from 'node:path';
import {devices, webkit} from 'playwright';
import {launchBrowser} from './browser.mjs';

const widths = [320, 375, 390, 430, 1440];
const widthArg = process.argv.find(arg => arg.startsWith('--width='));
const requestedWidth = widthArg ? Number(widthArg.slice('--width='.length)) : null;
if (widthArg && !widths.includes(requestedWidth)) throw Error('Unknown reading test width: ' + widthArg);
const bookshelfOnly = process.argv.includes('--bookshelf');
const tapNavigation = process.argv.includes('--tap-navigation');
// The WebKit job consumes a deliberately draft-enabled build; published
// articles must still appear in a normal production build.
const sageArticle = JSON.parse(await readFile(resolve('writing/sage.json'),'utf8'));
const includeDrafts = process.argv.includes('--expect-sage-draft') || process.env.EXPECT_SAGE_DRAFT === '1';
const expectSageDraft = sageArticle.draft === true && includeDrafts;
const sagePublished = sageArticle.draft !== true;
const expectSageArticle = sagePublished || expectSageDraft;
const blogCards = [
  ['/blog/rim-rush/', '/assets/portfolio/rim-rush-home.jpg'],
  ...(expectSageArticle ? [['/blog/sage/', '/assets/portfolio/sage-daily-check-in.jpg']] : []),
];
if (tapNavigation && !bookshelfOnly) throw Error('--tap-navigation requires --bookshelf');
const root = resolve('dist');
const mime = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.woff2':'font/woff2',
  '.webp':'image/webp', '.jpg':'image/jpeg', '.png':'image/png', '.svg':'image/svg+xml', '.mp3':'audio/mpeg'};
const server = createServer(async (request, response) => {
  try {
    const file = resolve(root, '.' + new URL(request.url, 'http://local.test').pathname);
    if (!file.startsWith(root + sep) && file !== root) return response.writeHead(403).end();
    const target = (await stat(file)).isDirectory() ? resolve(file, 'index.html') : file;
    const bytes = await readFile(target);
    const headers = {'Content-Type':mime[extname(target)] ?? 'application/octet-stream', 'Content-Length':bytes.length};
    if (extname(target) === '.mp3') {
      headers['Accept-Ranges'] = 'bytes';
      const range = request.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
      if (range) {
        const [, first, last] = range;
        const start = first ? Number(first) : Math.max(0, bytes.length - Number(last));
        const end = first && last ? Math.min(bytes.length - 1, Number(last)) : bytes.length - 1;
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= bytes.length) {
          return response.writeHead(416, {'Content-Range':'bytes */'+bytes.length}).end();
        }
        const part = bytes.subarray(start,end+1);
        return response.writeHead(206,{...headers,'Content-Length':part.length,'Content-Range':`bytes ${start}-${end}/${bytes.length}`}).end(part);
      }
    }
    response.writeHead(200, headers).end(bytes);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(resolveListening => server.listen(0, '127.0.0.1', resolveListening));
const origin = 'http://127.0.0.1:' + server.address().port;

const waitForActiveLink = page => page.waitForFunction(() => {
  const nav = document.querySelector('.daybreak-site-bar nav');
  const active = nav.querySelector('a[aria-current]');
  if (!active) return false;
  const viewport = nav.getBoundingClientRect(), pill = active.getBoundingClientRect();
  return pill.left >= viewport.left - 1 && pill.right <= viewport.right + 1;
});

async function checkReadingPage(page, route) {
  assert.equal((await page.goto(origin + route)).status(), 200, route);
  await page.evaluate(() => document.fonts.ready);
  await waitForActiveLink(page);
  const layout = await page.evaluate(() => {
    const nav = document.querySelector('.daybreak-site-bar nav');
    const links = [...nav.querySelectorAll('a')];
    const switcher = document.querySelector('.daybreak-switch');
    const text = document.querySelector('.journal h1')?.getBoundingClientRect();
    const prose = [...document.querySelectorAll('.journal :is(h1,h2,p)')].filter(el => !el.closest('.case-gallery, .journal-post-link--thumbnail')).map(el => el.getBoundingClientRect());
    const width = document.documentElement.clientWidth;
    return {
      padding: links.map(link => getComputedStyle(link).padding),
      horizontalPadding: links.map(link => parseFloat(getComputedStyle(link).paddingInlineStart)),
      heights: links.map(link => Math.round(link.getBoundingClientRect().height)),
      widths: links.map(link => Math.round(link.getBoundingClientRect().width)),
      separateSwitch: nav.nextElementSibling === switcher && !nav.contains(switcher),
      gutters: text && [text.left, width - text.right],
      proseGutters: prose.map(box => [box.left, width - box.right]),
      overflow: document.documentElement.scrollWidth - width,
    };
  });
  assert.equal(new Set(layout.padding).size, 1, route);
  assert.ok(layout.horizontalPadding.every(value => value >= 6), route);
  assert.equal(new Set(layout.heights).size, 1, route);
  assert.ok(layout.heights.every(value => value >= 44) && layout.widths.every(value => value >= 44), route);
  assert.ok(new Set(layout.widths).size > 1, route);
  assert.ok(layout.overflow <= 1, route);
  if (route.startsWith('/blog/') || route === '/bookshelf/') assert.ok(layout.separateSwitch, route);
  if (layout.gutters) {
    assert.ok(Math.abs(layout.gutters[0] - layout.gutters[1]) <= 1, route);
    assert.ok(Math.min(...layout.gutters) >= 24, route);
    for (const gutters of layout.proseGutters) {
      assert.ok(Math.abs(gutters[0] - layout.gutters[0]) <= 1, route);
      assert.ok(Math.abs(gutters[1] - layout.gutters[1]) <= 1, route);
    }
    const isDraftPage = expectSageDraft && (route === '/blog/' || route === '/blog/sage/');
    assert.equal(await page.getByText("Review draft", {exact:false}).count(), Number(isDraftPage), route);
    assert.equal(await page.locator('meta[name="robots"][content="noindex"]').count(), Number(isDraftPage), route);
    if (route === "/blog/") {
      assert.equal(await page.locator('a.journal-post-link--thumbnail').count(), blogCards.length);
      assert.equal(await page.locator('a.journal-post-link[href="/blog/sage/"]').count(), Number(expectSageArticle));
      for (const [href, src] of blogCards) {
        const card = page.locator(`a.journal-post-link--thumbnail[href="${href}"]`);
        const thumbnail = card.locator('.journal-thumbnail');
        await thumbnail.waitFor();
        assert.equal(await thumbnail.getAttribute('src'), src);
        if (href === '/blog/sage/') {
          assert.match(await card.locator('h2').innerText(), /^Sage: Building a home for my health$/);
          if (expectSageDraft) assert.match(await card.locator('small').innerText(), /Review draft/);
          else assert.equal(await card.locator('time').getAttribute('datetime'), sageArticle.date, 'Published Sage Writing index date');
        }
        await thumbnail.scrollIntoViewIfNeeded();
        await page.waitForFunction(href => {
          const image = document.querySelector(`a.journal-post-link--thumbnail[href="${href}"] .journal-thumbnail`);
          return image?.complete && image.naturalWidth > 0 && image.naturalHeight > 0;
        }, href);
        const geometry = await thumbnail.evaluate(el => {
          const box = el.getBoundingClientRect(), row = el.closest('a').getBoundingClientRect();
          const text = el.closest('a').querySelector('.journal-post-copy').getBoundingClientRect();
          return {width:box.width, height:box.height, top:box.top, textTop:text.top, textHeight:text.height,
            radius:parseFloat(getComputedStyle(el).borderTopLeftRadius), left:row.left, right:row.right};
        });
        assert.ok(Math.abs(geometry.width - geometry.height) <= 1, 'square blog thumbnail: ' + href);
        assert.ok(geometry.radius > 0, 'rounded blog thumbnail: ' + href);
        if (await page.evaluate(() => innerWidth <= 600)) {
          assert.ok(Math.abs(geometry.height - geometry.textHeight) <= 1, 'mobile thumbnail and text same height: ' + href);
          assert.ok(Math.abs(geometry.top - geometry.textTop) <= 1, 'mobile thumbnail and text aligned: ' + href);
        }
        assert.ok(Math.abs(geometry.left - layout.gutters[0]) <= 1, route);
        assert.ok(Math.abs((await page.evaluate(() => document.documentElement.clientWidth)) - geometry.right - layout.gutters[1]) <= 1, route);
      }
    }
    if (route === "/blog/rim-rush/") {
      assert.equal(await page.locator("meta[name=robots][content=noindex]").count(), 0);
      assert.equal(await page.locator("article time").getAttribute("datetime"), "2026-12-26");
    }
  }
}

// A single image's link must contain its img even when mobile browser chrome
// leaves a short visual layout. Keep the caption/credit out of the image.
async function checkSingleImageCaption(page, palette) {
  const viewport = page.viewportSize();
  if (viewport.width > 430) return;
  await checkReadingPage(page, '/blog/rim-rush/');
  const single = page.locator('article [data-blog-single]').first();
  assert.ok(await single.count(), 'Published article has a single-image fixture');
  const image = single.locator('img');
  const original = await image.evaluate(el => Object.fromEntries(['src','width','height','alt'].map(name => [name,el.getAttribute(name)])));
  async function inspect(height, name) {
    await page.setViewportSize({width:viewport.width,height});
    const src = await image.getAttribute('src');
    await image.scrollIntoViewIfNeeded();
    await page.waitForFunction(src => {
      const image = document.querySelector('article [data-blog-single] img');
      return image?.getAttribute('src')===src && image.complete && image.naturalWidth > 0 && image.naturalHeight > 0;
    },src);
    const geometry = await single.evaluate(el => {
      const view=el.querySelector('.screen-view'), img=el.querySelector('img'), cap=el.querySelector('figcaption');
      const a=view.getBoundingClientRect(), b=img.getBoundingClientRect(), c=cap.getBoundingClientRect(),
        next=el.nextElementSibling?.getBoundingClientRect();
      return {viewBottom:a.bottom,imgBottom:b.bottom,captionTop:c.top,captionBottom:c.bottom,
        nextTop:next?.top ?? Infinity,captionOverflow:cap.scrollWidth-cap.clientWidth};
    });
    assert.ok(geometry.imgBottom<=geometry.viewBottom+1 && geometry.imgBottom<=geometry.captionTop+1 &&
      geometry.captionBottom<=geometry.nextTop+1 && geometry.captionOverflow<=1,
      'Single-image caption does not overlap artwork or adjacent text: '+JSON.stringify(geometry));
    if (process.env.SAGE_ARTICLE_SHOTS && height===560) {
      await mkdir(process.env.SAGE_ARTICLE_SHOTS,{recursive:true});
      await single.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
      await page.screenshot({path:resolve(process.env.SAGE_ARTICLE_SHOTS,`single-${viewport.width}-${palette}-${name}.png`),animations:'disabled'});
    }
  }
  try {
    await inspect(viewport.height, 'actual');
    await inspect(560, 'actual');
    // The existing published single frame is landscape. Exercise the same
    // single-figure component with a portrait and long wrapping caption as a
    // temporary geometry-only fixture; no article content is changed.
    const caption = single.locator('figcaption');
    const originalCaption = await caption.innerHTML();
    await image.evaluate(el => {
      el.setAttribute('src','/assets/portfolio/sage-daily-check-in.jpg');
      el.setAttribute('width','512'); el.setAttribute('height','936');
      el.setAttribute('alt','Portrait sample-data UI layout test fixture');
    });
    await caption.evaluate(el => { el.textContent = 'Portrait component test fixture. A longer credit line wraps vertically under the image without overlapping either the artwork or the following paragraph on a short phone viewport.'; });
    try {
      await inspect(560, 'portrait-fixture');
    } finally {
      await image.evaluate((el, attrs) => { for (const [name,value] of Object.entries(attrs)) value===null ? el.removeAttribute(name) : el.setAttribute(name,value); }, original);
      await caption.evaluate((el,html) => { el.innerHTML=html; }, originalCaption);
    }
  } finally {
    await page.setViewportSize(viewport);
  }
}

async function checkSageNarration(page, palette) {
  const player = page.locator('article [data-narration]');
  const media = player.locator('[data-narration-media]');
  assert.equal(await player.count(),1,'Sage player is rendered for the approved draft');
  await player.getByRole('button',{name:'Listen to this article'}).waitFor();
  assert.equal(await media.getAttribute('src'),null,'No audio fetched before a user gesture');
  assert.equal(await player.getAttribute('data-expanded'),'false');
  const choices = await player.locator('[data-narration-voice] [role="option"]').evaluateAll(els=>els.map(el=>({
    voice:el.dataset.value,src:el.dataset.src,duration:Number(el.dataset.duration),selected:el.getAttribute('aria-selected')
  })));
  assert.deepEqual(choices.map(v=>v.voice).sort(),['jane','paul']);
  const paul = choices.find(v=>v.voice==='paul'), jane=choices.find(v=>v.voice==='jane');
  assert.equal(paul.selected,'true','Same male default as the published Rim Rush narration');
  for(const choice of choices) {
    assert.match(choice.src,/^\/blog\/audio\/sage-[a-f0-9]{64}\.mp3$/);
    assert.ok(choice.duration>240 && choice.duration<720,'Complete narration duration is plausible');
  }
  // Real, content-hashed MP3 playback/seek/switch at one iPhone width and desktop;
  // no remote audio or synthetic test fixture. Other widths/themes check collapsed UI.
  const width = page.viewportSize().width;
  if(palette !== 'day' || ![390,1440].includes(width)) return;
  for(const choice of choices) {
    const response = await fetch(origin+choice.src,{headers:{Range:'bytes=0-127'}});
    assert.equal(response.status,206,'Audio serves byte ranges');
    assert.match(response.headers.get('content-range'),/^bytes 0-127\/\d+$/);
    assert.equal((await response.arrayBuffer()).byteLength,128);
  }
  await player.getByRole('button',{name:'Listen to this article'}).click();
  await player.getByRole('button',{name:'Pause article narration'}).waitFor({timeout:25000});
  await page.waitForFunction(()=>{const m=document.querySelector('[data-narration-media]'); return m.currentTime>0.1&&!m.paused;});
  assert.ok(Math.abs(await media.evaluate(el=>el.duration)-paul.duration)<1.5,'Actual Paul MP3 duration matches manifest');
  await player.getByRole('button',{name:'Pause article narration'}).click();
  await player.getByRole('button',{name:'Playback speed: 1×'}).click();
  await player.getByRole('option',{name:'1.25×'}).click();
  await player.getByRole('button',{name:'Narration voice: Male'}).click();
  await player.getByRole('option',{name:'Female'}).click();
  assert.equal(await media.getAttribute('src'),null,'Voice switch leaves the new source unloaded');
  assert.equal(await player.locator('[data-narration-time]').innerText(),'0:00');
  await player.getByRole('button',{name:'Play article narration'}).click();
  await player.getByRole('button',{name:'Pause article narration'}).waitFor({timeout:25000});
  await page.waitForFunction(()=>{const m=document.querySelector('[data-narration-media]');return m.currentTime>0.1&&!m.paused;});
  assert.ok(Math.abs(await media.evaluate(el=>el.duration)-jane.duration)<1.5,'Actual Jane MP3 duration matches manifest');
  assert.equal(await media.evaluate(el=>el.playbackRate),1.25,'Speed preference survives voice switch');
  const position = Math.floor(jane.duration/2);
  await player.locator('[data-narration-seek]').evaluate((el,value)=>{el.value=String(value);el.dispatchEvent(new Event('input',{bubbles:true}));},position);
  await page.waitForFunction(value=>{const m=document.querySelector('[data-narration-media]');return !m.seeking && Math.abs(m.currentTime-value)<2;},position,{timeout:15000});
  // Verify genuine continued playback and restored pause affordance after seeking,
  // including WebKit's waiting → seeked/timeupdate sequence.
  try {
    await page.waitForFunction(value=>{const m=document.querySelector('[data-narration-media]');return !m.paused && !m.seeking && m.currentTime>value+0.1;},position,{timeout:15000});
    await player.getByRole('button',{name:'Pause article narration'}).waitFor({timeout:15000});
  } catch(error) {
    console.error('Sage post-seek playback state:',await media.evaluate(m=>({paused:m.paused,seeking:m.seeking,currentTime:m.currentTime,readyState:m.readyState,error:m.error?.message,playerState:m.closest('[data-narration]').dataset.state})));
    throw error;
  }
  await player.getByRole('button',{name:'Pause article narration'}).click();
  assert.ok(await media.evaluate(el=>el.paused),'Playback pauses after seeking');
  const bounds=await player.evaluate(el=> {
    const r=el.getBoundingClientRect(), parent=el.parentElement.getBoundingClientRect();
    return {left:r.left,right:r.right,parentLeft:parent.left,parentRight:parent.right,overflow:el.scrollWidth-el.clientWidth};
  });
  assert.ok(bounds.left>=bounds.parentLeft-1 && bounds.right<=bounds.parentRight+1 && bounds.overflow<=1,'Expanded narration fits the article width');
  console.log(`Sage real MP3 narration: both voices, lazy loading, ranges, switch, seek and pause at ${width}px`);
}

async function checkSageArticle(page, palette) {
  if (!expectSageArticle) return;
  await checkReadingPage(page, '/blog/sage/');
  assert.equal(await page.locator('body').getAttribute('data-daybreak-sky'), palette);
  assert.equal(await page.locator('body').getAttribute('data-writing-page'), 'article');
  assert.equal(await page.locator('article h1').innerText(), 'Sage: Building a home for my health');
  assert.equal(await page.locator('article time').count(), Number(sagePublished), 'Only published articles have a publication date');
  if (sagePublished) assert.equal(await page.locator('article time').getAttribute('datetime'),sageArticle.date);
  await checkSageNarration(page, palette);
  assert.equal(await page.locator('article [data-blog-gallery]').count(), 6);
  assert.equal(await page.locator('article figure[data-screen-slide]').count(), 16);
  assert.equal(await page.locator('article figure[data-blog-figure="sage"]').count(), 10);
  assert.equal(await page.locator('article figure[data-blog-figure="sage"] img[width="710"][height="1536"]').count(), 6, 'Six genuine portrait phone screenshots');
  assert.equal(await page.locator('article figure[data-blog-figure="sage"] img[width="704"][height="396"]').count(), 2, 'Both genuine radial screenshots cropped around the selector');
  assert.equal(await page.locator('article .journal-social-link svg[aria-hidden="true"]').count(), 1);
  assert.equal(await page.locator('article .journal-social-link a').getAttribute('href'), 'https://www.linkedin.com/posts/anshulramprasad_vibeathon-lovable-openclaw-activity-7465675358755864576-SeCf');
  assert.equal(await page.getByRole('heading', {name:'What is Sage?',exact:true}).count(), 1);
  const expectedProductLinks = ['https://chatgpt.com/', 'https://lovable.dev/',
    'https://supercell.com/en/games/clashroyale/', 'https://www.duolingo.com/',
    'https://www.linkedin.com/games/', 'https://www.todoist.com/ramble',
    'https://playvalorant.com/', 'https://www.counter-strike.net/cs2', 'https://gritapp.net/'];
  for (const href of expectedProductLinks) {
    const link = page.locator(`article > p a[href="${href}"]`);
    assert.equal(await link.count(), 1, href);
    assert.equal(await link.locator('strong').count(), 1, 'Product mention is bold and remains linked: '+href);
    assert.ok(await link.locator('strong').evaluate(el=>Number(getComputedStyle(el).fontWeight)>=600), 'Product mention visibly bold: '+href);
  }
  const layout = await page.locator('article').evaluate(article => {
    const sections = [...article.querySelectorAll(':scope > :is(h1,h2,p,.case-gallery)')].map(el => {
      const r = el.getBoundingClientRect();
      return {name:el.tagName,top:r.top,bottom:r.bottom,width:r.width,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth};
    });
    return sections;
  });
  for (let i=0;i<layout.length;i++) {
    const item = layout[i];
    assert.ok(item.scrollWidth <= item.clientWidth+1, 'Sage block wraps: '+JSON.stringify(item));
    if (i) assert.ok(layout[i-1].bottom <= item.top+1, 'Adjacent Sage blocks do not overlap: '+JSON.stringify([layout[i-1],item]));
  }
  const shotDir = process.env.SAGE_ARTICLE_SHOTS;
  const width = page.viewportSize().width;
  const snap = async name => {
    if (shotDir && width <= 430) {
      await mkdir(shotDir,{recursive:true});
      // Viewport screenshots, never full-page: exact theme and phone width.
      await page.screenshot({path:resolve(shotDir,`sage-${width}-${palette}-${name}.png`),animations:'disabled'});
    }
  };
  await page.evaluate(() => scrollTo({top:0,behavior:'instant'}));
  await snap('intro');
  const credits = [
    'https://supercell.com/en/games/clashroyale/blog/release-notes/october-update/',
    'https://blog.duolingo.com/how-streaks-keep-duolingo-learners-committed-to-their-language-goals/',
    'https://www.linkedin.com/help/linkedin/answer/a6296670',
    'https://www.linkedin.com/posts/amix3k_todoist-ramble-is-coming-to-mobile-im-highly-activity-7357034378671054850--OEt',
    'https://esports.gg/news/valorant/valorant-6-10-patch-notes-the-new-spray-wheel-takes-center-stage/',
    'https://gritapp.net/',
  ];
  assert.deepEqual(await page.locator('article figcaption a').evaluateAll(links => links.map(a => a.getAttribute('href'))), credits);
  const radial = page.locator('article [data-blog-gallery]').filter({has:page.locator('img[src="/blog/media/sage-inspiration-valorant.webp"]')});
  assert.deepEqual(await radial.locator('figure img').evaluateAll(images=>images.map(image=>image.getAttribute('src'))),
    ['/blog/media/sage-inspiration-valorant.webp','/blog/media/sage-phone-radial-check-in.jpg','/blog/media/sage-phone-radial-ramble.jpg'],
    'Real expanded Check-In and Ramble states share the original inspiration carousel');
  await radial.scrollIntoViewIfNeeded();
  await radial.locator('figure img').evaluateAll(images => images.forEach(image => image.loading='eager'));
  await page.waitForFunction(() => {
    const reference = document.querySelector('img[src="/blog/media/sage-inspiration-valorant.webp"]');
    const images = [...(reference?.closest('[data-blog-gallery]')?.querySelectorAll('figure img') ?? [])];
    return images.length === 3 && images.every(image => image.complete && image.naturalWidth > 0 && image.naturalHeight > 0);
  });
  const radialGeometry = await radial.locator('figure img').evaluateAll(images => images.map(image => ({
    intrinsic: image.naturalWidth / image.naturalHeight,
    frame: image.closest('.screen-view').offsetWidth / image.closest('.screen-view').offsetHeight,
    frameSize: [image.closest('.screen-view').offsetWidth, image.closest('.screen-view').offsetHeight],
    dimensions: [image.naturalWidth, image.naturalHeight]
  })));
  assert.deepEqual(radialGeometry.map(item=>item.dimensions), [[880,495],[704,396],[704,396]]);
  for (const item of radialGeometry) {
    assert.ok(Math.abs(item.intrinsic - 16/9) < .002, 'Matched 16:9 reference and crops');
    assert.ok(Math.abs(item.frame - item.intrinsic) < .02, 'Radial slide fits the landscape frame');
    assert.deepEqual(item.frameSize, radialGeometry[0].frameSize, 'All three radial frames have the same dimensions');
  }
  const galleries = await page.locator('article [data-blog-gallery]').all();
  for (let i=0;i<galleries.length;i++) {
    const comparison = galleries[i], strip = comparison.locator('.screen-strip[data-coverflow]');
    const controls = comparison.locator('.screen-controls'), caption = comparison.locator('.coverflow-caption');
    const slides = comparison.locator('figure[data-screen-slide]');
    const count = await slides.count();
    if (count===1) {
      // New standalone Sage phone visuals: prove their intrinsic geometry and
      // keyboard-focused glow remain independent of caption and prose layout.
      assert.equal(await comparison.getAttribute('data-blog-single'),'');
      assert.equal(await slides.first().getAttribute('data-blog-figure'),'sage');
      const view=slides.first().locator('.screen-view'), img=view.locator('img');
      await comparison.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
      await img.scrollIntoViewIfNeeded();
      await page.waitForFunction(i=>{
        const image=document.querySelectorAll('article [data-blog-gallery]')[i]?.querySelector('img');
        return image?.complete && image.naturalWidth===710 && image.naturalHeight===1536;
      },i);
      const inspect=()=>comparison.evaluate(el=>{
        const view=el.querySelector('.screen-view'), img=view.querySelector('img'), cap=el.querySelector('figcaption');
        const a=view.getBoundingClientRect(), b=img.getBoundingClientRect(), c=cap.getBoundingClientRect(), g=el.getBoundingClientRect(),
          next=el.nextElementSibling?.getBoundingClientRect();
        const halo=getComputedStyle(view,'::after');
        return {stage:[a.width,a.height,b.width,b.height,c.height,g.height],imageBottom:b.bottom-g.top,captionTop:c.top-g.top,
          captionBottom:c.bottom-g.top,nextTop:(next?.top??Infinity)-g.top,overflow:cap.scrollWidth-cap.clientWidth,
          fit:getComputedStyle(img).objectFit,haloOpacity:Number(halo.opacity),haloAnimation:halo.animationName};
      });
      const before=await inspect();
      assert.ok(before.imageBottom<=before.captionTop+1 && before.captionBottom<=before.nextTop+1 && before.overflow<=1);
      assert.equal(before.fit,'contain');
      await view.focus();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Shift+Tab');
      await page.waitForFunction(i=>{
        const view=document.querySelectorAll('article [data-blog-gallery]')[i]?.querySelector('.screen-view');
        return view===document.activeElement && Number(getComputedStyle(view,'::after').opacity)>.99;
      },i);
      const focused=await inspect();
      assert.deepEqual(focused.stage,before.stage,'Standalone keyboard glow preserves geometry');
      assert.ok(focused.haloOpacity>.99);
      await comparison.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
      await snap('standalone-'+(i+1));
      await view.evaluate(el=>el.blur());
      continue;
    }
    assert.ok(count >= 2, 'Each Sage inspiration has a comparison carousel');
    await strip.waitFor();
    await controls.locator('[data-screen-step="1"]').waitFor();
    await comparison.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    const reducedMotion = await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
    assert.equal(await caption.locator('[data-caption-size][aria-hidden="true"][inert]').count(), count);
    assert.equal(await caption.locator('[data-caption-active]').count(), 1);
    assert.equal(await comparison.locator('.sage-figure-label').count(), 0, 'No Sage prototype pill');
    let reference;
    for (let index=0;index<count;index++) {
      if (index) await controls.locator('[data-screen-step="1"]').click();
      assert.match(await controls.locator('output').innerText(), new RegExp('^'+(index+1)+' / '));
      // Non-active slides may be outside the clipped stage or inert. Check
      // every real image after selecting its slide as a reader would.
      const src = await slides.nth(index).locator('img').getAttribute('src');
      await page.waitForFunction(({i,src}) => {
        const image = document.querySelectorAll('article [data-blog-gallery]')[i]?.querySelector('[data-coverflow-current="true"] img');
        return image?.getAttribute('src')===src && image.complete && image.naturalWidth>0 && image.naturalHeight>0;
      }, {i,src});
      await page.waitForFunction(i => {
        const gallery=document.querySelectorAll('article [data-blog-gallery]')[i];
        return [...gallery.querySelectorAll('[data-blog-figure="sage"]')].every(slide => {
          const alpha=Number(getComputedStyle(slide.querySelector('.screen-view'),'::after').opacity);
          return slide.dataset.coverflowCurrent==='true' ? alpha>.99 : alpha<.01;
        });
      },i);
      const geometry = await comparison.evaluate(el => {
        const strip=el.querySelector('.screen-strip'), caption=el.querySelector('.coverflow-caption'), controls=el.querySelector('.screen-controls'),
          active=caption.querySelector('[data-caption-active]'), following=el.nextElementSibling;
        const gallery=el.getBoundingClientRect(), a=strip.getBoundingClientRect(), b=caption.getBoundingClientRect(), c=controls.getBoundingClientRect(),
          d=active.getBoundingClientRect(), e=following?.getBoundingClientRect();
        const current=el.querySelector('[data-coverflow-current="true"] .screen-view img'), view=current.closest('.screen-view');
        const halo=getComputedStyle(view,'::after');
        return {stageBottom:a.bottom-gallery.top,captionTop:b.top-gallery.top,captionBottom:b.bottom-gallery.top,controlTop:c.top-gallery.top,
          captionOverflow:caption.scrollWidth-caption.clientWidth,activeBottom:d.bottom-gallery.top,
          fit:getComputedStyle(current).objectFit, sage:view.closest('figure').dataset.blogFigure==='sage',
          haloContent:halo.content,haloOpacity:Number(halo.opacity),haloAnimation:halo.animationName,haloTransition:halo.transitionDuration,
          stable:[gallery.width,gallery.height,a.height,b.height,c.width,c.height,c.top-gallery.top,e ? e.top-gallery.top : 0],
          dimensions:[...el.querySelectorAll('figure[data-screen-slide] .screen-view')].map(view=>[view.offsetWidth,view.offsetHeight])};
      });
      assert.ok(geometry.stageBottom<=geometry.captionTop+1 && geometry.activeBottom<=geometry.captionBottom+1 &&
        geometry.captionBottom<=geometry.controlTop+1 && geometry.captionOverflow<=1,
        'Sage caption stays below image and before navigation: '+JSON.stringify(geometry));
      assert.equal(geometry.fit,'contain','Sage screenshots must not crop in the comparison');
      if (geometry.sage) {
        assert.ok(geometry.haloOpacity>.99,'Focused Sage image has completed its fade');
        assert.equal(geometry.haloAnimation,reducedMotion?'none':'sage-figure-breathe');
        if (reducedMotion) assert.equal(geometry.haloTransition,'0s');
      } else assert.equal(geometry.haloContent,'none','External inspiration images must not glow');
      if (reference) {
        assert.ok(geometry.stable.every((value,j)=>Math.abs(value-reference.stable[j])<=1),
          'Stage, reserved caption, controls and following prose stay put: '+JSON.stringify([reference.stable,geometry.stable]));
        assert.deepEqual(geometry.dimensions,reference.dimensions,'Glow and navigation preserve individual image dimensions');
      } else reference=geometry;
      if (index===0) await snap('comparison-'+(i+1)+'-inspiration');
      else if (geometry.sage) await snap('comparison-'+(i+1)+'-sage-'+(index+1));
    }
    assert.equal(await comparison.locator('[data-coverflow-current="true"]').getAttribute('data-blog-figure'), 'sage');
    await comparison.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await snap('comparison-'+(i+1));
    await controls.locator('[data-screen-step="-1"]').click();
    assert.match(await controls.locator('output').innerText(), new RegExp('^'+(count-1)+' / '));
  }
}

async function checkHomePolish(page, width) {
  await page.goto(origin + '/');
  await page.evaluate(() => document.fonts.ready);
  const nav = page.locator('.daybreak-site-bar nav');
  await page.waitForFunction(() => document.querySelector('.daybreak-site-bar nav').dataset.bead === 'off');
  await page.evaluate(() => {
    window.polishEntries = [];
    document.addEventListener('animationstart', event => {
      if (!/^daybreak-(?:card-arrive|role-arrive|contact-arrive|track-bloom)$/.test(event.animationName)) return;
      window.polishEntries.push([event.target.closest('[data-drift]')?.id || event.target.closest('[data-drift]')?.dataset.drift, event.animationName]);
    },true);
  });
  const initial = await nav.evaluate(row => {
    const contact = [...row.querySelectorAll('a')].find(link => link.hash === '#contact').getBoundingClientRect();
    const bounds = row.getBoundingClientRect(), theme = row.nextElementSibling.getBoundingClientRect();
    return {contactRight: contact.right, rowRight: bounds.right, switchLeft:theme.left, width:row.clientWidth};
  });
  assert.ok(initial.switchLeft - initial.rowRight >= 3, 'theme has its own fixed gap');
  if (width >= 390) assert.ok(initial.contactRight <= initial.rowRight + 1, 'Contact is fully visible at initial home position');
  const order = await page.locator('#about').evaluate(section => {
    const photo = section.querySelector('figure');
    const personal = [...section.querySelectorAll('.about-personal p')];
    return {after:personal.every(p => !!(photo.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING)),
      intro:section.querySelector('.about-intro p a')?.href,paragraphs:personal.map(p => p.textContent)};
  });
  assert.ok(order.after && order.intro === 'https://twimbit.com/' && order.paragraphs.length === 2);
  assert.match(order.paragraphs[0], /^Away from my agents/);
  assert.match(order.paragraphs[1], /^I am 5x certified/);
  assert.deepEqual(await page.locator('#product-manager p a').evaluateAll(links => links.map(a => a.getAttribute('href'))), ['/projects/rae/', '/projects/reengage/']);
  const bead = nav.locator('.site-bar-bead');
  const themeBox=await page.locator('[data-daybreak-switch]').boundingBox();
  const choose = async (id, delta = 0) => {
    await page.evaluate(({id, delta}) => {
      const t=document.getElementById(id).getBoundingClientRect().top + scrollY;
      const inset=parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
      scrollTo({top:t-inset+delta,behavior:'instant'});
    }, {id,delta});
  };
  await choose('about',3);
  await page.waitForFunction(() => document.querySelector('.site-bar a[aria-current]')?.hash === '#about');
  const aboutLayout=await page.locator('#about').evaluate(section=>{
    const boxes=[...section.querySelectorAll('.about-intro,.daybreak-portrait,.about-personal')].map(el=>el.getBoundingClientRect());
    return {introRight:boxes[0].right,introBottom:boxes[0].bottom,introLeft:boxes[0].left,photoLeft:boxes[1].left,photoBottom:boxes[1].bottom,personalLeft:boxes[2].left,personalTop:boxes[2].top};
  });
  if(width===1440)assert.ok(Math.abs(aboutLayout.introLeft-aboutLayout.personalLeft)<=1 && aboutLayout.personalTop-aboutLayout.introBottom>=0 && aboutLayout.personalTop-aboutLayout.introBottom<=20 && aboutLayout.photoLeft>=aboutLayout.introRight,'desktop personal copy flows directly below intro beside photo: '+JSON.stringify(aboutLayout));
  if(width===390)assert.ok(aboutLayout.personalTop>=aboutLayout.photoBottom,'mobile personal copy follows photo');
  await choose('projects',-24);
  await page.waitForTimeout(80);
  assert.equal(await nav.locator('a[aria-current]').getAttribute('href'),'#about','whitespace retains the last reading section');
  await bead.evaluate(el=>{window.polishBeadTransitions=[];el.addEventListener('transitionrun',e=>window.polishBeadTransitions.push(e.propertyName));});
  await choose('projects',3);
  await page.waitForFunction(() => document.querySelector('.site-bar a[aria-current]')?.hash === '#projects');
  assert.equal(await nav.getAttribute('data-bead'),'on');
  if (width === 1440) await page.waitForFunction(()=>window.polishBeadTransitions.includes('translate'));
  await page.waitForFunction(() => {
    const current=document.querySelector('.site-bar a[aria-current]').getBoundingClientRect();
    const mark=document.querySelector('.site-bar-bead').getBoundingClientRect();
    return Math.abs(current.left-mark.left)<=1 && Math.abs(current.width-mark.width)<=1;
  });
  assert.deepEqual(await page.locator('[data-daybreak-switch]').boundingBox(),themeBox);
  const card=page.locator('#file-rim-rush');
  await card.scrollIntoViewIfNeeded();
  await card.evaluate(el=>el.querySelector('img').decode());
  await page.waitForFunction(()=>document.querySelector('#file-rim-rush').hasAttribute('data-arrived'));
  if (width === 390) {
    assert.equal(await card.locator('img').evaluate(el=>getComputedStyle(el).objectFit),'cover','Rim Rush fills the mobile square');
    assert.equal(await page.locator('#file-ocean-world img').evaluate(el=>getComputedStyle(el).objectPosition),'100% 50%','Ocean World frames the diver');
  }
  await page.waitForFunction(()=>!document.querySelector('#file-rim-rush').hasAttribute('data-entering'));
  const reveal = await card.evaluate(el=>({name:getComputedStyle(el).animationName,opacity:getComputedStyle(el).opacity,transform:getComputedStyle(el).transform}));
  assert.deepEqual(reveal,{name:'none',opacity:'1',transform:'none'},'settled content has no lingering animation or pose');
  const arrivals = await page.evaluate(()=>window.polishEntries.filter(([id,name])=>id==='file-rim-rush'&&name==='daybreak-card-arrive').length);
  assert.equal(arrivals,width===390?0:1,'the card enters at most once');
  await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(350);
  assert.ok(await card.evaluate(el=>el.hasAttribute('data-arrived')&&!el.hasAttribute('data-entering')),'return scrolling never re-enters an arrived card');
  assert.equal(await page.evaluate(()=>window.polishEntries.filter(([id,name])=>id==='file-rim-rush'&&name==='daybreak-card-arrive').length),arrivals);
  await choose('experience');
  await page.waitForFunction(()=>document.querySelector('.daybreak-track').hasAttribute('data-arrived')&&document.querySelector('#product-manager').hasAttribute('data-arrived'));
  await page.waitForFunction(()=>!document.querySelector('#product-manager').hasAttribute('data-entering'));
  assert.equal(await page.locator('#product-manager').evaluate(el=>getComputedStyle(el).animationName),'none');
  assert.equal(await page.evaluate(()=>window.polishEntries.filter(([id,name])=>id==='product-manager'&&name==='daybreak-role-arrive').length),width===390?0:1);
  assert.equal(await page.evaluate(()=>window.polishEntries.filter(([id,name])=>id==='track'&&name==='daybreak-track-bloom').length),width===390?0:1);
  await choose('contact');
  await page.waitForFunction(()=>document.querySelector('.daybreak-contact-links li').hasAttribute('data-arrived'));
  await page.waitForFunction(()=>!document.querySelector('.daybreak-contact-links li').hasAttribute('data-entering'));
  assert.equal(await page.locator('.daybreak-contact-links li').first().evaluate(el=>getComputedStyle(el).animationName),'none');
  const count=await page.evaluate(()=>window.polishEntries.filter(([id,name])=>id==='contact'&&name==='daybreak-contact-arrive').length);
  assert.ok(width===390?count===0:count>=1&&count<=4,'each contact control reveals once');
}

async function checkThemeSpill(page) {
  const originalMotion=await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
  await page.emulateMedia({reducedMotion:'no-preference'});
  // Verify origin and persistence on a genuine reading page, without
  // depending on screenshot/readback speed while the 3D surface is moving.
  await page.goto(origin+'/blog/rim-rush/');
  await page.evaluate(()=>document.fonts.ready);
  const toggle=page.getByRole('switch',{name:'Night sky'});
  await toggle.waitFor();
  await page.evaluate(()=>{
    const root=document.documentElement;
    window.testSpills=[];
    const record=()=>{
      if(!root.hasAttribute('data-theme-spill'))return;
      const bounds=document.querySelector('[data-daybreak-switch]').getBoundingClientRect();
      const origin=root.style.getPropertyValue('--spill-origin').split(' ').map(parseFloat);
      window.testSpills.push({kind:root.dataset.themeSpill,origin,expected:[bounds.left+bounds.width/2,bounds.top+bounds.height/2],radius:parseFloat(root.style.getPropertyValue('--spill-radius')),required:Math.hypot(Math.max(origin[0],innerWidth-origin[0]),Math.max(origin[1],innerHeight-origin[1]))});
    };
    new MutationObserver(record).observe(root,{attributes:true,attributeFilter:['data-theme-spill']});
    document.querySelector('article').scrollIntoView({block:'center',behavior:'instant'});
  });
  const top=await page.evaluate(()=>scrollY), box=await toggle.boundingBox();
  const previous=await toggle.getAttribute('aria-checked'), night=previous!=='true';
  const target=night?'night':'day', opposite=night?'day':'night';
  await toggle.click();
  await page.waitForFunction(theme=>document.body.dataset.daybreakSky===theme,target);
  await page.waitForFunction(()=>window.testSpills.length>0);
  const spill=await page.evaluate(()=>window.testSpills[0]);
  assert.ok(['native','fallback'].includes(spill.kind),JSON.stringify(spill));
  assert.ok(spill.origin.every((value,i)=>Math.abs(value-spill.expected[i])<1),'spill begins at real toggle');
  assert.ok(spill.radius>=spill.required, 'viewport covered');
  await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-theme-spill'));
  assert.deepEqual(await toggle.boundingBox(),box,'theme never moves toggle');
  assert.equal(await page.evaluate(()=>scrollY),top,'theme does not scroll the page');
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('daybreak:sky')),night?'night':'dawn');
  // Alternate the desired palette three times without waiting on a snapshot.
  await toggle.evaluate(async button=>{
    button.click();
    await new Promise(resolve=>setTimeout(resolve,40));
    button.click();
    await new Promise(resolve=>setTimeout(resolve,40));
    button.click();
  });
  await page.waitForFunction(theme=>document.body.dataset.daybreakSky===theme&&!document.documentElement.hasAttribute('data-theme-spill'),opposite);
  await page.goto(origin+'/bookshelf/');
  await page.waitForFunction(theme=>document.body.dataset.daybreakSky===theme,opposite);
  await page.emulateMedia({reducedMotion:'reduce'});
  await toggle.click();
  await page.waitForFunction(theme=>document.body.dataset.daybreakSky===theme,target);
  assert.equal(await page.locator('html').getAttribute('data-theme-spill'),null,'reduced motion switches instantly');
  // Leave the pre-test palette in place for subsequent reading-route checks.
  await toggle.click();
  await page.waitForFunction(theme=>document.body.dataset.daybreakSky===theme,opposite);
  await page.emulateMedia({reducedMotion:originalMotion?'reduce':'no-preference'});
}

async function checkProjectAdjacency(page,mobile) {
  await page.goto(origin+'/projects/rae/');
  const nav=page.getByRole('navigation',{name:'Project navigation'});
  const fixedMarker = () => page.locator('.daybreak-site-bar nav').evaluate(row=>{
    const current=row.querySelector('a[aria-current]');
    const bead=row.querySelector('.site-bar-bead');
    const c=getComputedStyle(current),b=getComputedStyle(bead),box=current.getBoundingClientRect();
    return {href:current.getAttribute('href'),x:box.left,w:box.width,fill:c.backgroundImage,bead:b.display,transition:c.transitionDuration};
  });
  await page.evaluate(()=>document.fonts.ready);
  const before=await fixedMarker();
  assert.ok(before.href==='/#projects' && before.fill!=='none' && before.bead==='none' && before.transition==='0s',JSON.stringify(before));
  assert.equal(await nav.getByRole('link',{name:'No previous project'}).getAttribute('aria-disabled'),'true');
  const next=nav.getByRole('link',{name:'Next project: Rae Engage'});
  const layout=await next.evaluate(link=>{
    const target=link.getBoundingClientRect(), row=link.closest('nav').getBoundingClientRect(), back=link.closest('nav').querySelector('a[href="/#projects"]').getBoundingClientRect();
    return {width:target.width,height:target.height,inside:target.right<=row.right+1,right:target.left>=back.right,aligned:Math.abs(target.top-back.top)<=1};
  });
  assert.ok(layout.width>=44&&layout.height>=44&&layout.inside&&layout.right&&layout.aligned,JSON.stringify(layout));
  await (mobile?next.tap():next.click());await page.waitForURL('**/projects/reengage/');
  await page.evaluate(()=>document.fonts.ready);
  const after=await fixedMarker();
  assert.deepEqual(after,before,'adjacent case pages use the same stationary native Projects pill');

  const previous=nav.getByRole('link',{name:'Previous project: Rae'});
  await previous.focus();await page.keyboard.press('Enter');await page.waitForURL('**/projects/rae/');
  await page.goto(origin+'/projects/openclaw/');
  assert.equal(await nav.getByRole('link',{name:'No next project'}).getAttribute('aria-disabled'),'true');
  assert.equal(await nav.getByRole('link',{name:'Previous project: Rim Rush'}).getAttribute('href'),'/projects/rim-rush/');
}

async function checkBookshelfFirstPaint(page) {
  // Block only the deferred runtime so the startup theme and control footprint can be tested in isolation.
  const surface = url => url.pathname.endsWith('/daybreak-surface.js');
  const block = route => route.abort();
  await page.route(surface, block);
  let rowWidth;
  try {
    assert.equal((await page.goto(origin + '/bookshelf/')).status(), 200);
    await page.getByRole('heading', {name:'Bookshelf', exact:true}).waitFor();
    assert.equal(await page.locator('body').getAttribute('data-daybreak-sky'), 'night');
    const pending = page.locator('[data-daybreak-switch]');
    assert.notEqual(await pending.getAttribute('hidden'), null);
    const layout = await pending.evaluate(button => ({
      width: button.getBoundingClientRect().width,
      visibility: getComputedStyle(button).visibility,
      rowWidth: button.previousElementSibling.clientWidth,
    }));
    assert.ok(layout.width >= 40, 'reserve the fixed switch before initialization');
    assert.equal(layout.visibility, 'hidden');
    rowWidth = layout.rowWidth;
  } finally {
    await page.unroute(surface, block);
  }
  assert.equal((await page.reload()).status(), 200);
  const ready = page.getByRole('switch', {name:'Night sky'});
  await ready.waitFor();
  assert.equal(await ready.evaluate(button => button.previousElementSibling.clientWidth), rowWidth);
  assert.equal(await ready.getAttribute('aria-checked'), 'true');
}

async function checkBookshelfTheme(page, mobile) {
  const theme = page.getByRole('switch', {name:'Night sky'});
  const switchSky = async () => {
    if (!mobile) return theme.click();
    // This fixed control is already visible after scrolling. Tap the rendered target
    // instead of letting the locator's WebKit helper scroll the page a second time.
    const target = await theme.evaluate(button => {
      const box = button.getBoundingClientRect();
      const x = box.left + box.width / 2, y = box.top + box.height / 2;
      return {x, y, hittable:!button.matches(':disabled,[aria-disabled=true]') && button.contains(document.elementFromPoint(x, y))};
    });
    assert.ok(target.hittable, 'the fixed theme switch remains touchable while reading');
    await page.touchscreen.tap(target.x, target.y);
  };
  assert.equal(await theme.getAttribute('aria-checked'), 'true');
  await page.locator('[data-book-sound]').uncheck();
  const book = page.locator('[data-book="game-frame"]');
  await (mobile ? book.tap() : book.click());
  await page.evaluate(() => window.scrollTo({top:120, behavior:'instant'}));
  const shelfState = () => page.evaluate(() => {
    const shelf = document.querySelector('.daybreak-bookshelf');
    const ledge = shelf.querySelector('.daybreak-shelf');
    const detail = shelf.querySelector('.daybreak-book-detail');
    return {
      href: location.href, navigation: performance.timeOrigin, scroll: scrollY,
      width: shelf.getBoundingClientRect().width, height: shelf.getBoundingClientRect().height,
      selection: shelf.querySelector('[data-book][aria-pressed="true"]').dataset.book,
      caption: shelf.querySelector('[data-caption-title]').textContent,
      scheme: getComputedStyle(shelf).colorScheme, ink: getComputedStyle(shelf).color,
      ledge: getComputedStyle(ledge).backgroundImage, detail: getComputedStyle(detail).backgroundImage,
    };
  });
  const {scheme: nightScheme, ink: nightInk, ledge: nightLedge, detail: nightDetail, ...night} = await shelfState();
  const switchBox = await theme.boundingBox();
  // Observe the actual route-specific paint path. Full-root snapshots are
  // deliberately avoided on the composited shelf, including on WebKit.
  const reduce = await page.evaluate(() => {
    const root = document.documentElement;
    window.shelfSpills = [];
    new MutationObserver(() => {
      if (!root.hasAttribute('data-theme-spill')) return;
      window.shelfSpills.push({kind: root.dataset.themeSpill,
        origin: root.style.getPropertyValue('--spill-origin').split(' ').map(parseFloat)});
    }).observe(root, {attributes:true, attributeFilter:['data-theme-spill']});
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  await switchSky();
  await page.waitForFunction(() => document.body.dataset.daybreakSky === 'day');
  if (!reduce) {
    await page.waitForFunction(() => window.shelfSpills.length > 0);
    const spills = await page.evaluate(() => window.shelfSpills);
    assert.ok(spills.every(spill => spill.kind === 'fallback'), 'Bookshelf uses the lightweight wash, not a full-root snapshot');
    assert.ok(Math.abs(spills[0].origin[0] - (switchBox.x + switchBox.width / 2)) < 1 &&
      Math.abs(spills[0].origin[1] - (switchBox.y + switchBox.height / 2)) < 1, 'wash begins at the actual toggle');
  } else {
    assert.deepEqual(await page.evaluate(() => window.shelfSpills), [], 'reduced motion does not animate the shelf palette');
  }
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-theme-spill') && !document.querySelector('.daybreak-theme-wash'));
  assert.equal(await theme.getAttribute('aria-checked'), 'false');
  const {scheme: dayScheme, ink: dayInk, ledge: dayLedge, detail: dayDetail, ...day} = await shelfState();
  assert.equal(day.selection, 'game-frame');
  assert.equal(day.caption, 'Game Frame');
  assert.deepEqual(day, night, 'switching themes keeps the route, scroll, layout and selection');
  assert.deepEqual(await theme.boundingBox(), switchBox, 'theme control stays fixed');
  assert.equal(nightScheme, 'dark');
  assert.equal(dayScheme, 'light');
  assert.notEqual(dayInk, nightInk);
  assert.notEqual(dayLedge, nightLedge);
  assert.notEqual(dayDetail, nightDetail);
  // The failing 430px path must survive repeated real touch switches with
  // every transition cleaned up and the same selected book/scroll state.
  if (page.viewportSize()?.width === 430 && !reduce) {
    for (let attempt = 0; attempt < 10; attempt++) {
      const palette = attempt % 2 === 0 ? 'night' : 'day';
      await switchSky();
      await page.waitForFunction(sky => document.body.dataset.daybreakSky === sky &&
        !document.documentElement.hasAttribute('data-theme-spill') && !document.querySelector('.daybreak-theme-wash'), palette);
      assert.equal(await theme.getAttribute('aria-checked'), String(palette === 'night'));
      const {scheme, ink, ledge, detail, ...settled} = await shelfState();
      assert.equal(scheme, palette === 'night' ? nightScheme : dayScheme);
      assert.deepEqual(settled, day, 'repeated theme switch preserves route, scroll, shelf and selection');
    }
    const repeated = await page.evaluate(() => window.shelfSpills);
    assert.equal(repeated.length, 11, 'one lightweight wash per switch, including initial Night to Day');
    assert.ok(repeated.every(spill => spill.kind === 'fallback'));
    console.log('Bookshelf 430px: 10 repeated real-tap theme switches passed without stale paint');
  }
  const links = page.getByRole('navigation', {name:'Portfolio'});
  const visit = async (name, route) => {
    const link = links.getByRole('link', {name, exact:true});
    const destination = await link.getAttribute('href');
    assert.equal(destination, route);
    // The reading navigation suite exercises actual taps and focus. Here, follow
    // the real link destination to isolate theme persistence from scroll gestures.
    const href = new URL(destination, origin).href;
    if (tapNavigation) {
      // Supplement the original same-tab direct navigation with a real user
      // round trip. Bring the link into the horizontal nav viewport and verify
      // it is the hit target before tapping (no hidden/programmatic click).
      const target = await link.evaluate(async button => {
        const row = button.parentElement;
        const box = button.getBoundingClientRect(), bounds = row.getBoundingClientRect();
        row.scrollLeft += (box.left + box.width / 2) - (bounds.left + bounds.width / 2);
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const visible = button.getBoundingClientRect();
        const x = visible.left + visible.width / 2, y = visible.top + visible.height / 2;
        return {x, y, hittable: button.contains(document.elementFromPoint(x, y))};
      });
      assert.ok(target.hittable, name + ' remains hittable in the reading navigation');
      const [response] = await Promise.all([
        page.waitForResponse(r => r.url() === href && r.request().isNavigationRequest()),
        page.waitForURL(href),
        mobile ? page.touchscreen.tap(target.x, target.y) : page.mouse.click(target.x, target.y),
      ]);
      assert.equal(response.status(), 200);
    } else {
      assert.equal((await page.goto(href)).status(), 200);
    }
    await theme.waitFor();
    assert.equal(await theme.getAttribute('aria-checked'), 'false');
    assert.equal(await page.locator('body').getAttribute('data-daybreak-sky'), 'day');
  };
  await visit('Writing', '/blog/');
  await visit('Bookshelf', '/bookshelf/');
  await switchSky();
  await page.waitForFunction(() => document.body.dataset.daybreakSky === 'night');
  assert.equal(await theme.getAttribute('aria-checked'), 'true');
}

async function checkAboutArrival(page, keyboard = false) {
  await page.waitForURL(url => url.hash === '#about');
  const about = page.locator('#about');
  assert.equal(await about.evaluate(el => getComputedStyle(el).outlineStyle), 'none');
  assert.equal(await about.locator('h2').evaluate(el => getComputedStyle(el).textDecorationLine), keyboard ? 'underline' : 'none');
  if (keyboard) assert.equal(await about.evaluate(el => el === document.activeElement), true);
}

async function checkBlogIndexHeadlineReflow(page, rootSize) {
  await page.goto(origin + '/blog/');
  await page.evaluate(size => { document.documentElement.style.fontSize = size; }, rootSize);
  await page.evaluate(() => document.fonts.ready);
  for (const [href] of blogCards) {
    const reading = await page.locator(`a.journal-post-link--thumbnail[href="${href}"]`).evaluate(link => {
      const copy = link.querySelector('.journal-post-copy');
      const title = copy.querySelector('h2');
      const date = copy.querySelector('small');
      const thumbnail = link.querySelector('.journal-thumbnail');
      const headline = document.createRange();
      headline.selectNodeContents(title);
      const bounds = element => {
        const rect = element.getBoundingClientRect();
        return {top:rect.top, bottom:rect.bottom, width:rect.width, height:rect.height};
      };
      return {
        title: bounds(title), date: bounds(date), copy: bounds(copy), thumb: bounds(thumbnail),
        ink: bounds(headline), titleOverflow: getComputedStyle(title).overflow, row: bounds(link),
        copyOverflow: getComputedStyle(copy).overflow,
        headline: title.textContent.trim(), dateText: date.textContent.trim(),
      };
    });
    assert.ok(reading.headline.length > 10, `blog headline present at root ${rootSize}`);
    assert.ok(reading.dateText.length > 0, `blog date present at root ${rootSize}`);
    // Font ascenders and descenders can extend beyond a line box. Check the actual text inside the card.
    assert.equal(reading.titleOverflow, 'visible');
    assert.ok(reading.ink.top >= reading.date.bottom && reading.ink.bottom <= reading.copy.bottom + 1,
      `blog headline fully rendered at root ${rootSize}`);
    assert.ok(reading.title.bottom <= reading.copy.bottom + 1, `headline fits copy at root ${rootSize}`);
    assert.ok(reading.date.top >= reading.copy.top - 1 && reading.date.bottom <= reading.copy.bottom + 1,
      `date fits copy at root ${rootSize}`);
    assert.equal(reading.copyOverflow, 'visible', `copy can grow at root ${rootSize}`);
    if (rootSize === '200%') {
      assert.equal(reading.thumb.width, 0);
      assert.equal(reading.copy.width, reading.row.width, 'enlarged headline takes the full card width');
    } else {
      assert.ok(reading.thumb.width > 0 && Math.abs(reading.thumb.width - reading.thumb.height) <= 1,
        'thumbnail remains square during reflow');
    }
  }
  await page.evaluate(() => { document.documentElement.style.removeProperty('font-size'); });
}

let browser, closing = false;
try {
  const sageRoute = await fetch(origin + '/blog/sage/');
  assert.equal(sageRoute.status, expectSageArticle ? 200 : 404, 'Sage route matches publication and build mode');
  const sageCase = await (await fetch(origin + '/projects/sage/')).text();
  const sitemap = await (await fetch(origin + '/sitemap.xml')).text();
  assert.equal(sageCase.includes('href="/blog/sage/"'), expectSageArticle, 'Case page links only to a visible Sage article');
  assert.equal(sitemap.includes('/blog/sage/'),sagePublished,'Only published Sage articles appear in sitemap');
  browser = process.env.HERO_BROWSER === 'chromium' ? await launchBrowser() : await webkit.launch();
  browser.on('disconnected', () => {
    if (!closing) console.error('Reading browser disconnected unexpectedly');
  });
  for (const width of requestedWidth === null ? widths : [requestedWidth]) {
    const mobile = width < 500;
    const context = await browser.newContext({
      ...(mobile ? devices['iPhone 15'] : {}),
      viewport: {width, height:844},
      reducedMotion: width === 390 ? 'reduce' : 'no-preference',
    });
    try {
      const page = await context.newPage();
      page.on('crash', () => console.error('Reading page crashed at ' + width + 'px: ' + page.url()));
      page.on('close', () => console.log('Reading page closed at ' + width + 'px: ' + page.url()));
      await context.route('**/*', route => route.request().url().startsWith(origin) ? route.continue() : route.abort());
      if (bookshelfOnly) {
        await checkReadingPage(page, '/blog/');
        await page.getByRole('switch', {name:'Night sky'}).click();
        await page.waitForFunction(() => document.body.dataset.daybreakSky === 'night');
        if (width === 390) await checkBookshelfFirstPaint(page);
        else await checkReadingPage(page, '/bookshelf/');
        await checkBookshelfTheme(page, mobile);
        console.log(`Bookshelf theme and ${tapNavigation ? 'real-tap' : 'direct'} navigation passed at ${width}px`);
        continue;
      }
      if (width === 390 || width === 1440) { await checkHomePolish(page,width); await checkProjectAdjacency(page,mobile); await checkThemeSpill(page); }
      await checkReadingPage(page, '/blog/rim-rush/');
      await checkSingleImageCaption(page, 'day');
      await checkSageArticle(page, 'day');
      await checkReadingPage(page, '/blog/');
      if (width === 320) {
        await checkBlogIndexHeadlineReflow(page, '125%');
        await checkBlogIndexHeadlineReflow(page, '200%');
      }
      const nav = page.getByRole('navigation', {name:'Portfolio'});
      const theme = page.getByRole('switch', {name:'Night sky'});
      const themeBox = await theme.boundingBox();
      const active = nav.getByRole('link', {name:'Writing', exact:true});
      const canClip = await active.evaluate(link => {
        const row = link.parentElement;
        const clippedPosition = link.offsetLeft + link.offsetWidth - row.clientWidth - 10;
        if (clippedPosition < 0) return false;
        row.scrollLeft = clippedPosition;
        return true;
      });
      if (canClip) {
        await page.waitForFunction(() => document.querySelector('.daybreak-site-bar nav').hasAttribute('data-current-clipped'));
        assert.equal(await active.evaluate(link => getComputedStyle(link).textDecorationLine), 'underline');
        await active.focus();
        await waitForActiveLink(page);
      }
      assert.deepEqual(await theme.boundingBox(), themeBox);
      const about = nav.getByRole('link', {name:'About', exact:true});
      await about.focus();
      assert.ok(await about.evaluate(link => {
        const button = link.getBoundingClientRect(), row = link.parentElement.getBoundingClientRect();
        return button.left >= row.left - 1 && button.right <= row.right + 1;
      }));
      await theme.click();
      await page.waitForFunction(() => document.body.dataset.daybreakSky === 'night');
      await checkReadingPage(page, '/blog/');
      await checkSageArticle(page, 'night');
      await checkReadingPage(page, '/blog/rim-rush/');
      await checkSingleImageCaption(page, 'night');
      assert.equal(await theme.getAttribute('aria-checked'), 'true');
      const gallery = page.locator('.case-gallery .screen-controls').first();
      await gallery.locator('[data-screen-step="1"]').click();
      assert.match(await gallery.locator('output').innerText(), /^2 \/ /);
      await checkReadingPage(page, '/bookshelf/');
      if (mobile) {
        const book = page.locator('[data-book="game-frame"]');
        await book.tap();
        const selection = page.locator('[data-shelf-selection][data-active]');
        assert.ok(await selection.isVisible());
        assert.match(await selection.innerText(), /Game Frame/);
        await book.focus();
        await page.keyboard.press('End');
        const lastBook = page.locator('[data-book]').last();
        assert.equal(await lastBook.getAttribute('aria-pressed'), 'true');
        assert.ok(await lastBook.evaluate(el => el === document.activeElement));
        const lastTitle = await lastBook.getAttribute('data-title');
        assert.equal(await selection.locator('[data-shelf-selection-title]').innerText(), lastTitle);
      }
      await checkReadingPage(page, '/blog/rim-rush/');
      // Keep the same manual scroll as a visitor returning to About. Check the actual hit
      // target after paint so a late layout cannot silently move the row back to Blog.
      await nav.evaluate(row => { row.scrollLeft = 0; });
      const target = await about.evaluate(async link => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const row = link.parentElement;
        const viewport = row.getBoundingClientRect(), box = link.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return {
          visible: box.left >= viewport.left - 1 && box.right <= viewport.right + 1,
          hittable: link.contains(hit), scroll: row.scrollLeft, left: box.left, top: box.top,
          hit: hit?.tagName, href: hit?.closest('a')?.getAttribute('href'),
        };
      });
      assert.ok(target.visible && target.hittable, `About at ${width}px: ${JSON.stringify(target)}`);
      await (mobile ? about.tap() : about.click());
      await checkAboutArrival(page);
      await page.goto(origin + '/');
      const cue = page.getByRole('link', {name:'Scroll down to About'});
      await (mobile ? cue.tap() : cue.click());
      await checkAboutArrival(page);
      await page.goto(origin + '/');
      await cue.focus();
      await page.keyboard.press('Enter');
      await checkAboutArrival(page, true);
      await page.goto(origin + '/blog/rim-rush/');
      await about.focus();
      await page.keyboard.press('Enter');
      await checkAboutArrival(page, true);
      // A real touch selection must not leave a hover or selection fill on the hero.
      if (mobile) {
        await page.goto(origin + '/');
        const contact = page.getByRole('navigation', {name:'Portfolio'}).getByRole('link', {name:'Contact', exact:true});
        await contact.tap();
        await page.waitForURL(url => url.hash === '#contact');
        await page.waitForFunction(() => document.querySelector('.site-bar nav a[href="#contact"]')?.hasAttribute('aria-current'));
        await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, 0); });
        await page.waitForFunction(() => {
          const nav = document.querySelector('.site-bar nav');
          return scrollY <= 1 && nav.dataset.bead === 'off' && !nav.querySelector('a[aria-current]');
        });
        const state = await contact.evaluate(link => ({
          hover: getComputedStyle(link).backgroundColor,
          bead: getComputedStyle(link.parentElement.querySelector('.site-bar-bead')).opacity,
        }));
        assert.equal(state.hover, 'rgba(0, 0, 0, 0)');
        assert.equal(state.bead, '0');
      }
      console.log(`Daybreak reading nav passed at ${width}px in Day and Night`);
    } finally {
      await context.close();
    }
  }
} finally {
  closing = true;
  await browser?.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
