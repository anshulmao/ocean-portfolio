import {PORTFOLIO_MEDIA} from '../ocean-refined/portfolio-content.js';
import {PROJECT_BRIEFS} from './project-briefs.mjs';
import {REEF_GALLERY_MEDIA, extraReefScreens} from './reef-portfolio-gallery.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {DAYBREAK_READING_SKY_BOOT} from './daybreak-chrome.mjs';

const decode=value=>value.replaceAll('&amp;','&').replaceAll('&quot;','"');
export async function checkPortfolioPages({out,content,siteURL}){
  const files=['index.html','bookshelf/index.html',...content.projects.entries.map(entry=>`projects/${entry.id}/index.html`)];
  const sitemap=await fs.readFile(path.join(out,'sitemap.xml'),'utf8');
  assert.ok(!/\/(?:profile\.html|design-lab|direction)/.test(sitemap),'Noncanonical aliases leaked into sitemap');
  const aliases=[
    ['profile.html','/'], ['design-lab/daybreak/index.html','/'], ['design-lab/index.html','/'],
    ['directions.html','/'], ...Array.from({length:5},(_,i)=>[`direction-0${i+1}.html`,'/']),
    ...content.projects.entries.map(entry=>[`design-lab/daybreak/${entry.id}/index.html`,`/projects/${entry.id}/`]),
  ];
  for(const [file,route] of aliases) {
    const html=await fs.readFile(path.join(out,file),'utf8');
    assert.ok(html.includes('name="robots" content="noindex,follow"'),'Alias is indexable: '+file);
    assert.ok(html.includes(`<link rel="canonical" href="${siteURL}${route}">`),'Wrong alias destination: '+file);
    assert.ok(!html.includes('landing-analytics.js'),'Alias would double-count the canonical visit: '+file);
  }
  let linkCount=0,imageCount=0;
  for(const file of files){
    const html=await fs.readFile(path.join(out,file),'utf8');
    const route=file==='index.html'?'/':'/'+file.replace(/index\.html$/,'');
    assert.ok(!/name="robots"[^>]*noindex/.test(html),'Public canonical page is not indexable: '+file);
    assert.ok(html.includes(`<link rel="canonical" href="${siteURL}${route}">`),'Missing or wrong canonical: '+file);
    assert.ok(sitemap.includes(`<loc>${siteURL}${route}</loc>`),'Page missing from sitemap: '+file);
    assert.equal([...html.matchAll(/<h1(?:\s|>)/g)].length,1,'Expected one page heading: '+file);
    assert.ok(/<html lang="en"[\s>]/.test(html)&&/<main id="main"[\s>]/.test(html),'Missing document landmarks: '+file);
    if (file === 'bookshelf/index.html') {
      const boot = html.indexOf(DAYBREAK_READING_SKY_BOOT);
      const header = html.indexOf('<header class="site-bar daybreak-site-bar">');
      assert.ok(boot >= 0 && boot < header, 'Bookshelf theme must be set before the reading chrome renders');
      assert.ok(/<button\b[^>]*data-daybreak-switch/.test(html), 'Bookshelf theme switch missing');
    }
    for(const script of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)){
      if (file !== 'index.html' && script[0] === DAYBREAK_READING_SKY_BOOT) continue;
      if (script[1].includes('type="module"') && /src="\/analytics\.js"/.test(script[1])) continue;
      if (/src="\/assets\/daybreak\/(?:portfolio-entry|landing-analytics)\.js"/.test(script[1])) continue;
      const surface = /src="\/assets\/daybreak\/daybreak-surface\.js\?v=([a-f0-9]{12})"/.exec(script[1]);
      if (surface) {
        const bytes = await fs.readFile(path.join(out, 'assets/daybreak/daybreak-surface.js'));
        assert.equal(surface[1], createHash('sha256').update(bytes).digest('hex').slice(0, 12), 'Stale surface script fingerprint: '+file);
        continue;
      }
      if (file==='index.html' && script[1].includes('type="module"') && /src="\/assets\/daybreak\/faq-load\.js"/.test(script[1])) continue;
      assert.ok(script[1].includes('type="application/ld+json"'),'Unexpected reading-page script: '+file);
      const schema=JSON.parse(script[2]);
      assert.ok((Array.isArray(schema)?schema:[schema]).some(item=>item['@type']==='Person'&&item.name==='Anshul Ramprasad'),'Missing accurate Person data: '+file);
    }
    assert.ok(!/\b(?:world\.js|three\.module|\.glb\b|COPY_VARIANTS)\b|-[A-Z2-7]{8}\.js\b/.test(html),'World dependency/draft leaked into static page: '+file);
    const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(match=>match[1]);
    assert.equal(ids.length,new Set(ids).size,'Duplicate HTML IDs: '+file);
    for(const image of html.matchAll(/<img\b([^>]+)>/g)){
      imageCount++;
      assert.ok(/\balt="[^"]+"/.test(image[1]) || (image[1].includes('alt=""') && (image[1].includes('aria-hidden="true"') || (file==='index.html' && image[1].includes('class="shore-image"')))),'Image lacks meaningful alt: '+file);
      assert.ok(/\bwidth="\d+"/.test(image[1])&&/\bheight="\d+"/.test(image[1]),'Image lacks layout dimensions: '+file);
    }
    for(const responsive of html.matchAll(/\bsrcset="([^"]+)"/g)){
      for(const option of responsive[1].split(',')){
        const url=new URL(decode(option.trim().split(' ')[0]),'https://build.invalid/'+file);
        const target=path.resolve(out,decodeURIComponent(url.pathname).slice(1));
        assert.ok(url.origin==='https://build.invalid'&&target.startsWith(path.resolve(out)+path.sep),'Responsive image escapes build: '+option);
        await fs.access(target).catch(()=>assert.fail(`Broken srcset option in ${file}: ${option}`));
      }
    }
    for(const match of html.matchAll(/\b(?:href|src)="([^"]+)"/g)){
      const href=decode(match[1]);
      if(/^(?:https:\/\/|mailto:)/.test(href))continue;
      const url=new URL(href,'https://build.invalid/'+file);
      assert.equal(url.origin,'https://build.invalid','Unexpected local URL: '+href);
      let target=decodeURIComponent(url.pathname).slice(1);
      if(!target||target.endsWith('/'))target+='index.html';
      const resolved=path.resolve(out,target);
      assert.ok(resolved.startsWith(path.resolve(out)+path.sep),'Link escapes build: '+href);
      await fs.access(resolved).catch(()=>assert.fail(`Broken local asset/link in ${file}: ${href}`));
      // World fragment routing is intentionally interpreted by its archive;
      // static reading anchors must exist without any JavaScript.
      if(url.hash&&target!=='ocean.html'){
        const destination=await fs.readFile(resolved,'utf8');
        assert.ok(destination.includes(`id="${decodeURIComponent(url.hash.slice(1))}"`),`Broken fragment ${href} in ${file}`);
      }
      linkCount++;
    }
    const entry=content.projects.entries.find(entry=>file===`projects/${entry.id}/index.html`);
    if(entry){
      assert.ok(html.includes('daybreak-project') && html.includes('/assets/daybreak/daybreak-project.css'),file+' missing Daybreak project theme');
      assert.ok(html.includes(escapeHTML(entry.title)),file+' missing project title');
      assert.equal([...html.matchAll(/data-project-link="links"/g)].length,entry.links.length,file+' lost link attribution');
      if(entry.id==='ocean-world'){
        assert.ok(html.includes('Reef Portfolio'),file+' renamed public project title');
        assert.ok(html.includes('href="/ocean.html#finds/ocean-world" data-project-link="links"') && html.includes('class="dive-flag"'),'Reef CTA uses the dive flag and keeps tracking');
        assert.ok(!html.includes('>Source on GitHub<'),'Ocean World source CTA removed');
      }
      if(entry.id==='rim-rush'){
        assert.ok(html.includes('href="/blog/rim-rush/" data-project-link="links"') && html.includes('>Read blog post<'),'Rim Rush links to its blog from the CTA row');
        assert.ok(!html.includes('href="https://github.com/anshulmao/rim-rush"') && !html.includes('class="case-related-writing"'),'Rim Rush source and duplicate story links removed');
      }
      assert.equal([...html.matchAll(/class="dv-project-links"/g)].length,1,file+' must render one project CTA group');
      const idx=content.projects.entries.indexOf(entry);
      const neighbours=[content.projects.entries[idx-1],content.projects.entries[idx+1]];
      for(const [position,rel] of ['prev','next'].entries()){
        const expected=neighbours[position];
        const match=html.match(new RegExp(`<a class="case-page-arrow" href="([^"]+)" rel="${rel}"`));
        if(expected)assert.equal(match?.[1],`/projects/${expected.id}/`,file+' adjacent '+rel);
        else assert.ok(!match && html.includes(`aria-label="No ${rel==='prev'?'previous':'next'} project"`),file+' boundary arrow disabled');
      }
      const brief = html.indexOf('aria-labelledby="case-brief-title"');
      const deepDive = html.indexOf('<section class="case-deep-dive" aria-labelledby="deep-dive">');
      const caseNotes = html.indexOf('class="case-notes"');
      const ctas = html.indexOf('class="dv-project-links"');
      assert.ok(ctas >= 0 && ctas < brief && brief < deepDive && deepDive < caseNotes,file+' expected CTAs, TL;DR, then deep dive');
      assert.ok(html.slice(brief,deepDive).includes('<h2 id="case-brief-title">TL;DR</h2>'),file+' missing project brief heading');
      const excerpt = html.slice(brief,html.indexOf('</section>',brief));
      assert.ok(excerpt.includes('href="#deep-dive"'),file+' project brief must link to the deep dive');
      const {lead,overview,chapters}=PROJECT_BRIEFS[entry.id];
      assert.ok(!excerpt.includes('<table') && excerpt.includes(escapeHTML(lead)) && excerpt.includes(escapeHTML(overview)),file+' editorial overview');
      const words=(lead+' '+overview).split(/\s+/).length;
      assert.ok(words>=45 && words<=90,file+' overview length '+words);
      const gallery = html.indexOf('class="case-gallery"');
      if(gallery >= 0) assert.ok(brief < gallery && gallery < deepDive,file+' gallery must precede deep dive');
      assert.ok(html.slice(deepDive,caseNotes).includes('<h2 id="deep-dive" tabindex="-1">Deep dive</h2>'),file+' missing focusable deep dive target');
      const notes=html.slice(caseNotes);
      assert.ok(chapters.length>=3 && notes.includes('id="story-outcome"'),file+' missing chapters or outcome');
      let cursor=0;
      for(const {title,paragraphs,caption,takeaway} of chapters){
        for(const text of [title,...paragraphs,takeaway,caption].filter(Boolean)){
          cursor=notes.indexOf(escapeHTML(text),cursor);
          assert.ok(cursor>=0,file+' missing or out of order: '+text);
        }
      }
      const screens=new Set([entry.readingCover,entry.id,...(entry.gallery??[]),...(entry.readingGalleryExtras??[]),...extraReefScreens(entry.id)].map(id=>(PORTFOLIO_MEDIA[id]??REEF_GALLERY_MEDIA[id])?.src).filter(Boolean));
      assert.equal([...html.matchAll(/<figure data-screen-slide\b/g)].length,screens.size,file+' gallery mismatch');
    }
  }
  const homepage=await fs.readFile(path.join(out,'index.html'),'utf8');
  assert.ok(homepage.includes('class="reading-page daybreak home"') && homepage.includes('data-reading-section="projects"'),'Daybreak or its analytics hook is missing');
  assert.ok(homepage.includes('property="og:url" content="'+siteURL+'/"'),'Homepage social URL is not canonical');
  assert.ok(homepage.includes('viewBox="0 -70 1567 654"'),'Daybreak aura needs transparent feather headroom');
  const about=content.about.entries[0];
  for (const paragraph of [about.identity,about.summary,...about.body,content.about.contactIntro]) {
    assert.ok(homepage.replace(/<a\b[^>]*>(.*?)<\/a>/gs,'$1').includes(escapeHTML(paragraph)),'Homepage is missing shared copy: '+paragraph);
  }
  assert.ok(homepage.includes('<a href="https://twimbit.com">Twimbit</a>'),'About company link missing');
  assert.ok(homepage.indexOf('class="daybreak-portrait"') < homepage.indexOf('Away from my agents') && homepage.indexOf('Away from my agents') < homepage.indexOf('I am 5x certified'),'About personal paragraphs follow portrait');
  assert.ok(homepage.includes('<a href="/projects/rae/">Rae</a>') && homepage.includes('<a href="/projects/reengage/">Rae Engage</a>'),'Experience project links missing');
  for(const file of ['bookshelf/index.html','blog/index.html','blog/rim-rush/index.html',...content.projects.entries.map(entry=>`projects/${entry.id}/index.html`)]){
    const html=await fs.readFile(path.join(out,file),'utf8');
    const footer=html.match(/<footer class="bound daybreak-subpage-footer">([\s\S]*?)<\/footer>/)?.[1]??'';
    assert.ok(footer.indexOf('data-daybreak-feedback-slot')>=0 && footer.indexOf('data-daybreak-feedback-slot')<footer.indexOf('href="/"'),file+' feedback first');
    assert.deepEqual([...footer.matchAll(/<a href="([^"]+)"/g)].map(match=>match[1]),['/','/privacy.html'],file+' simplified footer');
  }
  const rimRush=await fs.readFile(path.join(out,'blog/rim-rush/index.html'),'utf8');
  const article=rimRush.match(/<article\b[^>]*>([\s\S]*?)<\/article>/)?.[1] ?? '';
  assert.ok(rimRush.includes('data-writing-page="article"') && rimRush.includes('landing-analytics.js'),'Writing article analytics hook missing');
  const writing=await fs.readFile(path.join(out,'blog/index.html'),'utf8');
  assert.ok(writing.includes('data-writing-page="index"') && writing.includes('landing-analytics.js'),'Writing index analytics hook missing');
  const play=[...article.matchAll(/<a[^>]+href="https:\/\/anshulmao\.github\.io\/rim-rush\/"[^>]*>Play Rim Rush<\/a>/g)];
  assert.equal(play.length,1,'Rim Rush article must have one Play Rim Rush CTA');
  const firstMention=article.indexOf('Basketball Legends');
  assert.ok(play[0].index < firstMention,'Rim Rush CTA must precede the first article paragraph');
  assert.equal(article.indexOf('<a href="https://www.y8.com/games/basketball_legends">Basketball Legends</a>'),
    firstMention-'<a href="https://www.y8.com/games/basketball_legends">'.length,'The first Basketball Legends mention must link to the 2016 game');
  assert.equal([...article.matchAll(/<figure data-screen-slide>/g)].length,5,'Rim Rush article lost a screenshot');
  assert.ok(article.includes('https://forum.y8.com/t/basketball-legends/1741'),'Rim Rush article lost the original screenshot credit');
  const css=await fs.readFile(path.join(out,'portfolio-reading.css'),'utf8');
  assert.ok(css.includes('prefers-reduced-motion'),'Reading stylesheet lacks reduced-motion support');
  for(const match of css.matchAll(/url\(['"]?([^)'"\s]+)['"]?\)/g))await fs.access(path.join(out,match[1]));
  return {pages:files.length,localLinks:linkCount,images:imageCount,analyticsScripts:files.length};
}
const escapeHTML=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
