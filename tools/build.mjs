import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import os from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {renderPortfolio} from './render-portfolio.mjs';
import {renderDaybreakSite} from './render-daybreak-site.mjs';
import {daybreakUtilityPage} from './daybreak-chrome.mjs';
import {preparePortfolioImages,SURFACE_MEDIA} from './portfolio-images.mjs';
import {REEF_GALLERY_MEDIA} from './reef-portfolio-gallery.mjs';
import {SITE_URL} from './site-identity.mjs';
import {copyAnalyticsSDK} from './sync-services.mjs';
import {bundleOcean} from './bundle-ocean.mjs';
import {packModels,writePack,writeZipped} from './pack-assets.mjs';
const launch=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const source=path.resolve(launch,'ocean-refined');
const out=path.join(launch,'dist');
if(path.dirname(out)!==launch||path.basename(out)!=='dist')throw Error('Unexpected build output path');
await fs.rm(out,{recursive:true,force:true});await fs.mkdir(out,{recursive:true});
await copyAnalyticsSDK(out);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
async function copy(rel){const file=path.join(source,rel),target=path.join(out,rel);await fs.mkdir(path.dirname(target),{recursive:true});await fs.copyFile(file,target);}
async function tree(rel,filter=()=>true){for(const item of await fs.readdir(path.join(source,rel),{withFileTypes:true})){const child=path.join(rel,item.name);if(item.isDirectory())await tree(child,filter);else if(filter(child))await copy(child);}}
// What a browser may keep for good lies in a folder named by what is in it: a changed file has a new address, so a returning
// visitor never pairs an old copy with a new script. Moves dist/<folder>'s files into that folder and returns its path.
async function versioned(folder){
  const from=path.join(out,folder),held=from+'.held',files=(await fs.readdir(from,{recursive:true,withFileTypes:true})).filter(item=>item.isFile()).map(item=>path.join(item.parentPath,item.name)).sort(),digest=createHash('sha256');
  for(const file of files){digest.update(path.relative(from,file).replaceAll('\\','/'));digest.update(await fs.readFile(file));}
  const name='v-'+digest.digest('hex').slice(0,16);await fs.rename(from,held);await fs.mkdir(from);await fs.rename(held,path.join(from,name));
  return `${folder}/${name}/`;
}
// The page's stylesheets. Its scripts are bundled below (bundle-ocean.mjs): only what they import ships, so the studio,
// the tests and the export tools stay private.
let html=await fs.readFile(path.join(source,'index.html'),'utf8');
for(const [,href] of html.matchAll(/<link\b[^>]*\shref="\.\/([^"]+\.css)"/g))await copy(href);
await copy('favicon.svg');await tree('assets/fonts');await tree('assets/portfolio',f=>!f.endsWith('.md'));await tree('assets/prepared/charts',f=>/\.(?:json|gz)$/.test(f));await tree('assets/prepared/portraits');
const fonts=await versioned('assets/fonts'),withFonts=text=>text.replace(/(?<=['"(]\.?\/)assets\/fonts\/(?!v-)/g,fonts),portraits=await versioned('assets/prepared/portraits');
// Only the prepared sound clips ship, in one pack; their sources stay in the repository (tools/prepare-audio.mjs cuts them).
{const clips={},folder=path.join(source,'assets/audio/clips');for(const name of (await fs.readdir(folder)).sort())clips[name]=await fs.readFile(path.join(folder,name));
 await fs.mkdir(path.join(out,'assets/audio'),{recursive:true});await fs.writeFile(path.join(out,'assets/audio/clips.bin'),writePack(clips));}
const audio=await versioned('assets/audio');
// The portfolio landmarks are built in code (landmark-builds.js); the anchor, wreck and chest models no longer ship, nor
// the imported coral habitats (removed with their prepared cache).
// No downloaded models remain beside the creature and coral sets: the manifest (empty) and the credits still ship.
const active=['manifest.json','CREDITS.md'];
for(const f of active)await copy('assets/models/'+f);
// Bake the studio's faceted shapes once, not on every visitor's device, and publish the creature and coral sets as two
// packs (pack-assets.mjs), each with a gzipped copy beside it: a static host sends such files as they are.
// MODEL_EXPORT names a folder to keep the exported GLBs in; the build check compares the packs with them.
const exported=process.env.MODEL_EXPORT||await fs.mkdtemp(path.join(os.tmpdir(),'ocean-models-'));
const creatureExport=spawnSync(process.execPath,[path.join(source,'tools/export-creature-set.mjs'),'--creatures-out',exported],{stdio:'inherit'});
if(creatureExport.status!==0)throw creatureExport.error||Error('Creature pack export failed');
const sets='assets/models/user-sets/sets/';
{const packs=await packModels({creatureSet:path.join(exported,'creature-set'),coralSet:path.join(source,sets,'coral-set')}),folder=path.join(out,'assets/models/user-sets');
 await fs.mkdir(folder,{recursive:true});for(const [name,bytes] of Object.entries(packs))await writeZipped(path.join(folder,name+'.bin'),bytes);
 for(const set of ['creature-set','coral-set'])for(const name of await fs.readdir(path.join(source,sets,set)))if(/\.md$/i.test(name)){await fs.mkdir(path.join(folder,set),{recursive:true});await fs.copyFile(path.join(source,sets,set,name),path.join(folder,set,name));}}
if(!process.env.MODEL_EXPORT)await fs.rm(exported,{recursive:true,force:true});
const models=await versioned('assets/models/user-sets');
const contentText=await fs.readFile(path.join(source,'portfolio-content.js'),'utf8'),variants=contentText.indexOf('export const COPY_VARIANTS =');
if(variants<0)throw Error('portfolio-content.js: COPY_VARIANTS not found');
// The prepared bathymetry charts (ocean-refined/tools/prepare-charts.mjs) name the scripts they were drawn from by
// SHA-256. Record that check in the published manifest so visitors need no extra script downloads to validate it.
{const file=path.join(out,'assets/prepared/charts/manifest.json'),manifest=JSON.parse(await fs.readFile(file,'utf8'));
 const stale=[];for(const name of Object.keys(manifest.sources))if(hash(await fs.readFile(path.join(source,name)))!==manifest.sources[name])stale.push(name);
 if(stale.length)console.warn(`Prepared charts are stale (${stale.join(', ')} changed): the page draws them live. Run node ocean-refined/tools/prepare-charts.mjs`);
 manifest.verifiedByBuild=stale.length===0;await fs.writeFile(file,JSON.stringify(manifest));}
const charts=await versioned('assets/prepared/charts');
// What the published scripts say differently from their sources. An edit that no longer finds its text stops the build.
const edits={'model-pack.js':[["const PACKS = '';",`const PACKS = './${models}';`]],'ambient-audio.js':[["const CLIP_PACK = '';",`const CLIP_PACK = './${audio}clips.bin';`]],
 'prepared-charts.js':[["'./assets/prepared/charts/'",`'./${charts}'`]],'field-guide.js':[['./assets/prepared/portraits/',`./${portraits}`]],
 // Keep approved baseline narratives; omit the copy-review draft alternatives.
 'portfolio-content.js':[[contentText.slice(variants),'export const COPY_VARIANTS = {};\n']]};

// The published page's stylesheets (ocean-refined/index.html keeps its separate files, which is how they are edited): the
// ones that hold up the first paint become one file, in the same order and without comments (a sheet for one medium is
// wrapped in that @media), so a phone's network waits for one of them instead of twenty-six.
async function bundleHead(html){
  const attribute=(tag,name)=>tag.match(new RegExp(`\\s${name}=["']([^"']*)["']`))?.[1];
  const sheets=[];
  html=html.replace(/([ \t]*)(<link\b[^>]*>)([ \t]*\n?)/g,(line,indent,tag)=>{
    const href=attribute(tag,'href')||'',media=attribute(tag,'media')||'all';
    // Only sheets beside the page: their url()s stay right in a bundle beside it.
    if(attribute(tag,'rel')!=='stylesheet'||!/^\.\/[\w.-]+\.css$/.test(href)||!['all','screen','print'].includes(media))return line;
    sheets.push({href,media});return sheets.length===1?`${indent}<!--site-css-->\n`:'';
  });
  if(sheets.length){
    // Comments go; strings (data: URIs among them) are passed over untouched.
    const strip=css=>css.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|\/\*[\s\S]*?\*\//g,(match,string)=>string||'').replace(/\n[ \t]*(?=\n)/g,'').replace(/\n{2,}/g,'\n');
    let css='';
    for(const {href,media} of sheets){const text=withFonts(strip(await fs.readFile(path.join(out,href),'utf8'))).trim();css+=media==='all'?text+'\n':`@media ${media}{\n${text}\n}\n`;}
    const name=`site-${hash(css).slice(0,12)}.css`;await fs.writeFile(path.join(out,name),css);
    html=html.replace('<!--site-css-->',`<link rel="stylesheet" href="./${name}">`);
  }
  return html;
}
// The icon is a few hundred bytes: in the page, it is not another request.
html=html.replace('href="./favicon.svg"',`href="data:image/svg+xml,${encodeURIComponent(await fs.readFile(path.join(source,'favicon.svg'),'utf8'))}"`);
html=html.replace('<title>Refined · Anshul · Beneath the surface</title>','<title>Anshul Ramprasad · Forward deployed AI</title>').replace("Anshul's quiet corner of the ocean. An interactive 3D landing scene.",'Anshul Ramprasad runs product for an enterprise AI sales platform and builds the fixes himself. Read the work or explore it as an ocean.');
html=html.replace(/<label class="arc-variant">[\s\S]*?<\/label>/,'<label hidden>Reading style <select id="copy-variant"><option value="baseline">Portfolio</option></select></label>');
html=html.replace('</head>','<meta property="og:title" content="Anshul Ramprasad · Forward deployed AI"><meta property="og:description" content="I run product for an enterprise AI sales platform and build the fixes myself. Read the work, or dive in."><meta property="og:type" content="website"><meta name="twitter:card" content="summary_large_image"><style>.launch-profile{display:none;position:fixed;left:24px;bottom:80px;z-index:12;padding:10px 15px;border-radius:24px;background:var(--w-ground);color:var(--w-ink);font:14px var(--ui-font);text-decoration:none}body[data-submerged="true"] .launch-profile{display:none}body[data-fallback="true"] .launch-profile{display:block}body[data-submerged="true"] .hero{visibility:hidden!important}@media(max-width:600px){.launch-profile{bottom:112px;left:24px}}</style></head>');
html=html.replace('</body>','<a class="launch-profile" href="./profile.html">Read without 3D</a></body>').replace('Enable JavaScript to explore the 3D ocean.','<a href="./profile.html">Read the portfolio without the 3D ocean.</a>');html=await bundleHead(withFonts(html));
const bundled=await bundleOcean({source,out,html,edits});await fs.writeFile(path.join(out,'ocean.html'),bundled.html);
// Three scripts keep a file and a plain name of their own: the public service settings, the reading pages' scroll fallback and their project galleries.
const SINGLE=['services-config.js','dive-scroll.js','coverflow.js'];
{const {transform}=await import('esbuild');for(const name of SINGLE)await fs.writeFile(path.join(out,name),(await transform(await fs.readFile(path.join(source,name),'utf8'),{format:'esm',target:'es2022',minifyWhitespace:true,minifySyntax:true,legalComments:'inline',charset:'utf8'})).code);}
// A script that does not parse takes everything it holds down with it in the browser, without a word: esbuild refuses a
// source that does not parse or imports a name that is not there, and what it wrote is read once more here.
{const broken=[...bundled.scripts,...SINGLE].map(name=>[name,spawnSync(process.execPath,['--check',path.join(out,name)],{encoding:'utf8'})]).filter(([,run])=>run.status!==0);
 if(broken.length)throw Error('Published scripts failed to parse:\n'+broken.map(([name,run])=>`${name}\n${run.stderr.trim()}`).join('\n\n'));}

const {PORTFOLIO_CONTENT,PORTFOLIO_MEDIA}=await import(pathToFileURL(path.join(source,'portfolio-content.js')));
const renderedMedia=await preparePortfolioImages({source,out,media:{...PORTFOLIO_MEDIA,...SURFACE_MEDIA,...REEF_GALLERY_MEDIA}});
const siteURL=SITE_URL;
const {routes: daybreakRoutes, relatedWriting}=await renderDaybreakSite({out, content:PORTFOLIO_CONTENT, media:renderedMedia, siteURL});
const reading=await renderPortfolio({out,content:PORTFOLIO_CONTENT,media:renderedMedia,siteURL,relatedWriting});
await fs.writeFile(path.join(out,'privacy.html'),daybreakUtilityPage({title:'Privacy',content:`<h1>Privacy</h1><h2>Feedback</h2><p>When you choose Send feedback, your star rating, optional reason and note, and dive depth (zero for reading-page or surface log feedback) are saved privately in Supabase for Anshul. Name and email are optional and stored only when you choose to include them; asking to get in touch requires an email so Anshul can reply. Feedback and contact details are not published or included in visit analytics.</p><h2>Reef photos</h2><p>Taking a photo downloads it to your device. Only choosing “Share with Anshul” uploads a reduced-size copy to private Supabase storage. Shared photos are not published automatically.</p><h2>Your place</h2><p>Where you stopped reading and where you last dived are kept in your browser, so the ocean and the reading page can show each other. They are not sent anywhere. Clearing this site’s data removes them.</p><h2>Analytics</h2><p>PostHog analytics measures public portfolio and Writing page visits and actions such as opening a project or article, starting article audio, diving, clicking a résumé link or successfully sending a note. Audio measurement records a play-button click and a successful playback start, each at most once per article page, not listening position, voice or speed. Preview deployments and this privacy page do not record visits. Once per visit it also records whether the 3D ocean loaded and how smoothly it ran: the graphics family (such as Apple or Adreno), the quality level, a screen-width class and frame times, and the name of a script that failed. None of this identifies your device. Analytics is on by default and can be turned off here or in Settings; it stays off if your browser sends Do Not Track or Global Privacy Control. No person profiles are created and your IP address is not stored in analytics. PostHog uses a pseudonymous browser ID; this is not a promise of complete anonymity. Session recordings and automatic form capture are disabled. Messages, FAQ question and answer text, feedback ratings, reasons, contact details and photo contents are not included in analytics; URL queries and fragments are removed. A separate tab-session journey records a finite set of sections seen, project actions, coarse dive checkpoints and tour outcomes. Sections count as seen after two visible seconds; ten active seconds is an engagement signal, not proof of reading. A random journey ID resets after 30 minutes without active-page measurement or a recorded action. Detailed swim tracks, coordinates, species lists, images and raw dive logs stay local. Only approved campaign labels are carried across pages in the same tab-session; names, emails and arbitrary link tags are discarded. The owner dashboard summarizes journeys without displaying their IDs or joining them across sessions.</p><button type="button" data-analytics-toggle hidden>Analytics on · turn off</button><h2>Portfolio FAQ</h2><p>When you ask the FAQ, your question, up to three earlier questions from the conversation, and approved portfolio notes are sent through OpenRouter for AI inference. Requests are limited to verified endpoints that do not retain prompts for ordinary or safety purposes and require zero data retention and no provider data collection. Please do not enter sensitive personal information. Questions and answers are saved privately in Supabase as described below.</p><h2>Storage and retention</h2><p>Preferences, analytics choices and local exploration records may be stored in your browser. Clearing site data removes these local records. Submitted feedback, photos and FAQ questions and answers remain privately stored until Anshul deletes them. To request deletion, <a href="mailto:anshulramprasad@gmail.com">contact Anshul</a> with the approximate submission date and details that identify your submission.</p><p>Submission protection uses temporary request counters and a keyed hash of a network address, removed on the next submission after two days. Supabase, PostHog and the hosting provider may process technical request logs. External links have their own privacy practices.</p>`}));
await fs.writeFile(path.join(out,'404.html'),daybreakUtilityPage({title:'Page not found',analytics:false,content:`<h1>This part of the reef is uncharted.</h1><div class="daybreak-recovery"><a href="/ocean.html">Return to the ocean</a><a href="/">Read the portfolio</a></div>`}));
// The reading pages use the ocean's fonts, at the same address.
for(const name of await fs.readdir(out,{recursive:true}))if(/\.(?:css|html)$/.test(name)){const file=path.join(out,name),text=await fs.readFile(file,'utf8'),next=withFonts(text);if(next!==text)await fs.writeFile(file,next);}

for(const [file,route] of [['ocean.html','/ocean.html']]){const pagePath=path.join(out,file);let page=await fs.readFile(pagePath,'utf8');page=page.replace('</head>',`<link rel="canonical" href="${siteURL}${route}"><meta property="og:url" content="${siteURL}${route}"><meta property="og:image" content="${siteURL}/assets/portfolio/home-page.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:image" content="${siteURL}/assets/portfolio/home-page.png"></head>`);await fs.writeFile(pagePath,page);}
await fs.writeFile(path.join(out,'robots.txt'),`User-agent: *\nAllow: /\nSitemap: ${siteURL}/sitemap.xml\n`);
await fs.writeFile(path.join(out,'sitemap.xml'),`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[...reading.routes,...daybreakRoutes].map(route=>`<url><loc>${siteURL}${route}</loc></url>`).join('')}</urlset>`);
const IMMUTABLE='public, max-age=31536000, immutable';
// What is published under a name made from its own bytes: the folders of versioned() (models, sounds, charts, portraits and
// fonts), the bundled stylesheet (bundleHead) and the ocean's scripts (bundle-ocean.mjs). A change gives it a new address,
// so a browser may keep it for good and a second visit asks for none of it again. Everything else is asked about on every
// visit, or every hour. No path matches two rules. (Each source reads as a plain regular expression too: that is how
// tools/perf-*.mjs serve a build with the host's headers.)
const cached=(source,value)=>({source,headers:[{key:'Cache-Control',value}]});
const headers=[{source:'/(.*)',headers:[{key:'X-Content-Type-Options',value:'nosniff'},{key:'Referrer-Policy',value:'strict-origin-when-cross-origin'},{key:'X-Frame-Options',value:'SAMEORIGIN'}]},
  cached('/((?!assets/|site-[0-9a-f]{12}\\.css|[a-z0-9-]+-[A-Z2-7]{8}\\.js).*)\\.(js|css|html|json)','public, max-age=0, must-revalidate'),
  cached('/assets/((?!.*v-[0-9a-f]{16}/).*)','public, max-age=3600, must-revalidate'),
  ...['/assets/(.*/v-[0-9a-f]{16}/.*)','/(site-[0-9a-f]{12})\\.css','/([a-z0-9-]+-[A-Z2-7]{8})\\.js','/blog/audio/([a-z0-9-]+-[a-f0-9]{64}\\.mp3)'].map(source=>cached(source,IMMUTABLE))];
const functions={'api/ask.mjs':{maxDuration:45,supportsCancellation:true}};
await fs.writeFile(path.join(launch,'vercel.json'),JSON.stringify({$schema:'https://openapi.vercel.sh/vercel.json',framework:null,buildCommand:'npm run build',installCommand:'npm install --omit=dev',outputDirectory:'dist',functions,headers},null,2)+'\n');
const files=[];async function inventory(dir){for(const item of await fs.readdir(dir,{withFileTypes:true})){const f=path.join(dir,item.name);if(item.isDirectory())await inventory(f);else files.push({file:path.relative(out,f).replaceAll('\\','/'),bytes:(await fs.stat(f)).size});}}await inventory(out);
await fs.writeFile(path.join(launch,'build-report.json'),JSON.stringify({generatedAt:new Date().toISOString(),files:files.length,bytes:files.reduce((n,f)=>n+f.bytes,0),largest:files.sort((a,b)=>b.bytes-a.bytes).slice(0,10),scripts:Object.fromEntries([...bundled.graph].map(([name,{modules}])=>[name,modules]))},null,2));console.log(JSON.stringify({files:files.length,MB:files.reduce((n,f)=>n+f.bytes,0)/1e6}));
