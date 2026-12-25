import {PORTFOLIO_MEDIA} from '../ocean-refined/portfolio-content.js';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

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
    for(const script of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)){
      if (script[1].includes('type="module"') && /src="\/analytics\.js"/.test(script[1])) continue;
      if (/src="\/assets\/daybreak\/(?:portfolio-entry|landing-analytics)\.js"/.test(script[1])) continue;
      const surface = /src="\/assets\/daybreak\/daybreak-surface\.js\?v=([a-f0-9]{12})"/.exec(script[1]);
      if (surface) {
        const bytes = await fs.readFile(path.join(out, 'assets/daybreak/daybreak-surface.js'));
        assert.equal(surface[1], createHash('sha256').update(bytes).digest('hex').slice(0, 12), 'Stale surface script fingerprint: '+file);
        continue;
      }
      if (file==='index.html' && script[1].includes('type="module"') && /src="\/assets\/daybreak\/faq-load\.js"/.test(script[1])) continue;
      if (script[1].includes('type="speculationrules"')) {
        // Fetching the next page ahead is fine; rendering it ahead would count a visit nobody made.
        const rules=JSON.parse(script[2]);
        assert.deepEqual(Object.keys(rules),['prefetch'],'Reading pages may prefetch, never prerender: '+file);
        continue;
      }
      assert.ok(script[1].includes('type="application/ld+json"'),'Unexpected reading-page script: '+file);
      const schema=JSON.parse(script[2]);
      assert.ok((Array.isArray(schema)?schema:[schema]).some(item=>item['@type']==='Person'&&item.name==='Anshul Ramprasad'),'Missing accurate Person data: '+file);
    }
    assert.ok(!/\b(?:world\.js|three\.module|\.glb\b|COPY_VARIANTS)\b/.test(html),'World dependency/draft leaked into static page: '+file);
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
      assert.ok(html.includes('The product</h2>') && html.includes('My contribution</h2>'),file+' missing project notes');
      const screens=new Set([entry.readingCover,entry.id,...(entry.gallery??[]),...(entry.readingGalleryExtras??[])].map(id=>PORTFOLIO_MEDIA[id]?.src).filter(Boolean));
      assert.equal([...html.matchAll(/<figure data-screen-slide\b/g)].length,screens.size,file+' gallery mismatch');
    }
  }
  const homepage=await fs.readFile(path.join(out,'index.html'),'utf8');
  assert.ok(homepage.includes('class="reading-page daybreak home"') && homepage.includes('data-reading-section="projects"'),'Daybreak or its analytics hook is missing');
  assert.ok(homepage.includes('property="og:url" content="'+siteURL+'/"'),'Homepage social URL is not canonical');
  // The sheets these pages link (the retired reading design's sheet is no longer published): reduced motion is
  // honoured, and every file a sheet names is there.
  const sheets=new Set();
  for(const file of files)for(const [,attributes] of (await fs.readFile(path.join(out,file),'utf8')).matchAll(/<link\b([^>]*)>/g)){
    const href=/\bhref="([^"]+)"/.exec(attributes)?.[1];if(!href||!/\brel="stylesheet"/.test(attributes))continue;
    const url=new URL(decode(href),'https://build.invalid/'+file);if(url.origin==='https://build.invalid')sheets.add(decodeURIComponent(url.pathname).slice(1));
  }
  assert.ok(sheets.size>0,'Reading pages link no stylesheet');
  let reducedMotion=false;
  for(const sheet of sheets){
    const css=await fs.readFile(path.join(out,sheet),'utf8');reducedMotion||=css.includes('prefers-reduced-motion');
    for(const match of css.matchAll(/url\(['"]?([^)'"\s]+)['"]?\)/g)){
      // Not files: inline images, and a filter named inside one (url(%23n) is url(#n) within a data: URI).
      if(/^(?:data:|#|%23|https?:)/.test(match[1]))continue;
      const target=decodeURIComponent(new URL(match[1],'https://build.invalid/'+sheet).pathname).slice(1);
      await fs.access(path.join(out,target)).catch(()=>assert.fail(`Broken url() in ${sheet}: ${match[1]}`));
    }
  }
  assert.ok(reducedMotion,'Reading stylesheets lack reduced-motion support');
  return {pages:files.length,localLinks:linkCount,images:imageCount,analyticsScripts:files.length};
}
const escapeHTML=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
