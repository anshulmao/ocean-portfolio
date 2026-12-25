import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {gzipSync} from 'node:zlib';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {renderPortfolio} from './render-portfolio.mjs';
import {renderDaybreakSite} from './render-daybreak-site.mjs';
import {daybreakUtilityPage} from './daybreak-chrome.mjs';
import {preparePortfolioImages,SURFACE_MEDIA} from './portfolio-images.mjs';
import {SITE_URL} from './site-identity.mjs';
import {copyAnalyticsSDK} from './sync-services.mjs';
import {hostHeaderRules} from './host-headers.mjs';
const launch=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const source=path.resolve(launch,'ocean-refined');
const out=path.join(launch,'dist');
if(path.dirname(out)!==launch||path.basename(out)!=='dist')throw Error('Unexpected build output path');
await fs.rm(out,{recursive:true,force:true});await fs.mkdir(out,{recursive:true});
await copyAnalyticsSDK(out);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const exists=file=>fs.access(file).then(()=>true,()=>false);
const posix=file=>file.replaceAll('\\','/');
async function copy(rel){const file=path.join(source,rel),target=path.join(out,rel);await fs.mkdir(path.dirname(target),{recursive:true});await fs.copyFile(file,target);}
async function tree(rel,filter=()=>true){for(const item of await fs.readdir(path.join(source,rel),{withFileTypes:true})){const child=path.join(rel,item.name);if(item.isDirectory())await tree(child,filter);else if(filter(child))await copy(child);}}
async function published(dir=out,found=[]){for(const item of await fs.readdir(dir,{withFileTypes:true})){const file=path.join(dir,item.name);if(item.isDirectory())await published(file,found);else found.push(posix(path.relative(out,file)));}return found;}
// The ocean page as it is edited (ocean-refined/index.html). Everything the build publishes for it is found from here:
// its stylesheets, its module scripts and whatever those import. No list of files is kept by hand.
const page=await fs.readFile(path.join(source,'index.html'),'utf8');
const attribute=(tag,name)=>tag.match(new RegExp(`\\s${name}=["']([^"']*)["']`))?.[1];
await copy('favicon.svg');await tree('assets/fonts');await tree('assets/portfolio',f=>!f.endsWith('.md'));await tree('assets/prepared/charts',f=>/\.(?:json|gz)$/.test(f));await tree('assets/prepared/portraits');
// Only the prepared sound clips ship; their sources stay in the repository (tools/prepare-audio.mjs cuts them).
await tree('assets/audio/clips');
// The portfolio landmarks are built in code (landmark-builds.js); the anchor, wreck and chest models no longer ship, nor
// the imported coral habitats (removed with their prepared cache).
// No downloaded models remain beside the creature and coral sets: the manifest (empty) and the credits still ship.
const active=['manifest.json','CREDITS.md'];
for(const f of active)await copy('assets/models/'+f);
// Bake the studio's faceted shapes once, not on every visitor's device.
const packRoot=path.join(out,'assets/models/user-sets/sets');
const creatureExport=spawnSync(process.execPath,[path.join(source,'tools/export-creature-set.mjs'),'--creatures-out',packRoot],{stdio:'inherit'});
if(creatureExport.status!==0)throw creatureExport.error||Error('Creature pack export failed');
await tree('assets/models/user-sets/sets/creature-set',f=>/\.md$/i.test(f));
await tree('assets/models/user-sets/sets/coral-set',f=>/\.(?:glb|json|md)$/i.test(f));

// Content-address the model packs so returning visitors never combine old cached
// GLBs/manifests with a new runtime. Hash both model bytes and their LOD recipe.
const packHash=createHash('sha256');
async function hashPack(directory){for(const entry of (await fs.readdir(directory,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){const file=path.join(directory,entry.name);if(entry.isDirectory())await hashPack(file);else{packHash.update(path.relative(packRoot,file).replaceAll('\\','/'));packHash.update(await fs.readFile(file));}}}
await hashPack(packRoot);for(const file of ['creature-kit.js','creature-species.js'])packHash.update(await fs.readFile(path.join(source,file)));
const packVersion='v-'+packHash.digest('hex').slice(0,16),packParent=path.join(out,'assets/models/user-sets',packVersion);
await fs.mkdir(packParent,{recursive:true});await fs.rename(packRoot,path.join(packParent,'sets'));
// A static host compresses text but sends model/gltf-binary as it is. Every model the page loads gets a gzipped copy
// beside it (the creature set 8.8 -> 3.2 MB) and assets.js is switched to fetch the copy and inflate it in the browser,
// falling back to the plain file. The creature copies are written after the pack is hashed, so its version is the models' own.
{const gzip=async file=>fs.writeFile(file+'.gz',gzipSync(await fs.readFile(file),{level:9})),creatures=path.join(packParent,'sets/creature-set');
 for(const name of await fs.readdir(creatures))if(name.endsWith('.glb'))await gzip(path.join(creatures,name));}
// The prepared bathymetry charts (ocean-refined/tools/prepare-charts.mjs) name the scripts they were drawn from by
// SHA-256. Record that check in the published manifest so visitors need no extra script downloads to validate it.
{const file=path.join(out,'assets/prepared/charts/manifest.json'),manifest=JSON.parse(await fs.readFile(file,'utf8'));
 const stale=[];for(const name of Object.keys(manifest.sources))if(hash(await fs.readFile(path.join(source,name)))!==manifest.sources[name])stale.push(name);
 if(stale.length)console.warn(`Prepared charts are stale (${stale.join(', ')} changed): the page draws them live. Run node ocean-refined/tools/prepare-charts.mjs`);
 manifest.verifiedByBuild=stale.length===0;await fs.writeFile(file,JSON.stringify(manifest));}

// The reading site, before the ocean's scripts: what it names of theirs (/analytics.js on every page) decides which
// modules keep an address of their own below.
const {PORTFOLIO_CONTENT,PORTFOLIO_MEDIA}=await import(pathToFileURL(path.join(source,'portfolio-content.js')));
const renderedMedia=await preparePortfolioImages({source,out,media:{...PORTFOLIO_MEDIA,...SURFACE_MEDIA}});
const siteURL=SITE_URL;
const reading=await renderPortfolio({out,content:PORTFOLIO_CONTENT,media:renderedMedia,siteURL});
const daybreakRoutes=await renderDaybreakSite({out, content:PORTFOLIO_CONTENT, media:renderedMedia, siteURL});
await fs.writeFile(path.join(out,'privacy.html'),daybreakUtilityPage({title:'Privacy',content:`<h1>Privacy</h1><h2>Feedback</h2><p>When you choose Send feedback, your star rating, optional reason and note, and dive depth (zero for reading-page or surface log feedback) are saved privately in Supabase for Anshul. Name and email are optional and stored only when you choose to include them; asking to get in touch requires an email so Anshul can reply. Feedback and contact details are not published or included in visit analytics.</p><h2>Reef photos</h2><p>Taking a photo downloads it to your device. Only choosing “Share with Anshul” uploads a reduced-size copy to private Supabase storage. Shared photos are not published automatically.</p><h2>Analytics</h2><p>PostHog analytics measures page visits and actions such as opening a project, diving, clicking a résumé link or successfully sending a note. Once per visit it also records whether the 3D ocean loaded and how smoothly it ran: the graphics family (such as Apple or Adreno), the quality level, a screen-width class and frame times, and the name of a script that failed. None of this identifies your device. Analytics is on by default and can be turned off here or in Settings; it stays off if your browser sends Do Not Track or Global Privacy Control. No person profiles are created and your IP address is not stored in analytics. PostHog uses a pseudonymous browser ID; this is not a promise of complete anonymity. Session recordings and automatic form capture are disabled. Messages, feedback reasons, contact details and photo contents are not included in analytics; URL queries and fragments are removed. A separate tab-session journey records a finite set of sections seen, project actions, coarse dive checkpoints and tour outcomes. Sections count as seen after two visible seconds; ten active seconds is an engagement signal, not proof of reading. A random journey ID resets after 30 minutes without active-page measurement or a recorded action. Detailed swim tracks, coordinates, species lists, images and raw dive logs stay local. Only approved campaign labels are carried across pages in the same tab-session; names, emails and arbitrary link tags are discarded. The owner dashboard summarizes journeys without displaying their IDs or joining them across sessions.</p><button type="button" data-analytics-toggle hidden>Analytics on · turn off</button><h2>Storage and retention</h2><p>Preferences, analytics choices and local exploration records may be stored in your browser. Clearing site data removes these local records. Submitted feedback, photos and FAQ questions and answers remain privately stored until Anshul deletes them. To request deletion, <a href="mailto:anshulramprasad@gmail.com">contact Anshul</a> with the approximate submission date and details that identify your submission.</p><p>Submission protection uses temporary request counters and a keyed hash of a network address, removed on the next submission after two days. Supabase, PostHog and the hosting provider may process technical request logs. External links have their own privacy practices.</p>`}));
await fs.writeFile(path.join(out,'404.html'),daybreakUtilityPage({title:'Page not found',analytics:false,content:`<h1>This part of the reef is uncharted.</h1><a href="/ocean.html">Return to the ocean</a> · <a href="/">Read the portfolio</a>`}));

// Fonts are published under a name made from their own bytes (outfit-400-<hash>.woff2), so the host can let a browser
// keep them for good. Every sheet and page the build writes passes through here: a reference to a published font becomes
// its hashed name, wherever the text sits (directory: the folder of the file holding it, for relative references).
const fonts=new Map(),FONT=/[^\s"'()=,]+\.woff2\b/g,HASHED_FONT=/-[0-9a-f]{12}\.woff2$/;
const fontPath=(reference,directory)=>path.posix.normalize(reference.startsWith('/')?reference.slice(1):path.posix.join(directory,reference));
async function fingerprintFonts(text,directory=''){
  for(const [reference] of text.matchAll(FONT)){
    const rel=fontPath(reference,directory);if(fonts.has(rel)||HASHED_FONT.test(rel)||rel.startsWith('..'))continue;
    const bytes=await fs.readFile(path.join(out,rel)).catch(()=>null);if(!bytes)continue;
    const named=rel.replace(/\.woff2$/,`-${hash(bytes).slice(0,12)}.woff2`);await fs.writeFile(path.join(out,named),bytes);fonts.set(rel,named);
  }
  return text.replace(FONT,reference=>{const named=fonts.get(fontPath(reference,directory));return named?reference.replace(/[^/]+$/,path.posix.basename(named)):reference;});
}
// Comments go; strings (data: URIs among them) are passed over untouched.
const strip=css=>css.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|\/\*[\s\S]*?\*\//g,(match,string)=>string||'').replace(/\n[ \t]*(?=\n)/g,'').replace(/\n{2,}/g,'\n');

// ---- The ocean's scripts -------------------------------------------------------------------------------------------
// The page's module scripts, in document order, are bundled by esbuild into hashed chunks beside the page (the source
// keeps its separate files: that is how it is edited, served by `npm run dev` and loaded by the tests that read it).
// - One entry imports the page's scripts in their order, so everything they reach statically becomes a handful of files
//   that run in exactly the order the separate script tags ran in. A dynamic import() anywhere in the graph becomes a
//   chunk of its own, fetched when it is asked for: deferring a feature needs no change here.
// - What that costs, chosen deliberately: separate tags gave each script its own fate, and one module gives them a
//   shared one. A script that throws while it is being evaluated now stops the scripts after it in the page's order.
//   Those before it have run and keep working, and analytics.js and health-report.js come first, so the failure is
//   still reported; the only code ahead of them is what a worker or the reading pages share with the page (three.js,
//   the shore, analytics itself). Keeping one fate per script would need one entry per tag: esbuild then cuts the
//   graph into about sixty chunks, a request each, and may run shared modules in a different order than the tags
//   did. The request count is the point of bundling, so the order is kept exact and the failure the tags guarded
//   against is caught earlier instead: a script that does not parse, or imports a name or a file that is not there,
//   fails this build (the duplicate `track` in archive.js that once took the portfolio down can no longer be
//   published), and the browser suites fail on any page error.
// - Names stay as written (whitespace and syntax only): an error in the console still reads. esbuild is a dependency,
//   not a devDependency: the host installs with --omit=dev, and a build that cannot bundle stops here.
// - Chunks sit beside the page, flat: modules find their assets with new URL('./x', import.meta.url) and with paths
//   relative to the document, and both must mean what they mean in the source.
const esbuild=await import('esbuild').catch(()=>{throw Error('esbuild is not installed: run npm install');});
const entries=[...page.matchAll(/<script\b[^>]*>/g)].map(([tag])=>attribute(tag,'type')==='module'&&attribute(tag,'src')).filter(src=>src&&!/^(?:[a-z]+:)?\/\//i.test(src));
if(!entries.length)throw Error('index.html: no module scripts to bundle');
for(const src of entries)if(!/^\.\/[\w./-]+\.js$/.test(src))throw Error(`index.html: write the module script "${src}" as ./name.js, like the others, so it is bundled with them`);
// Modules that keep their own address and are never bundled: public configuration, which tests and a deployment may
// replace by path.
const PUBLIC_MODULES=new Set(['services-config.js']);
// Modules another page asks for by a root address (the reading pages' /analytics.js, the classic page's
// /dive-scroll.js) keep that address; a stylesheet asked for the same way (/tokens.css) is published as it is.
const stable=[];
{const named=new Set();
 for(const file of await published())if(/\.html$/.test(file)||/^assets\/daybreak\/.*\.js$/.test(file))for(const [,name] of (await fs.readFile(path.join(out,file),'utf8')).matchAll(/["'(]\/([\w.-]+\.(?:js|css))(?=["')?#])/g))named.add(name);
 for(const name of [...named].sort()){if(await exists(path.join(out,name))||!await exists(path.join(source,name)))continue;if(name.endsWith('.css')||PUBLIC_MODULES.has(name))await copy(name);else stable.push(name);}}
// Patches the published scripts carry, applied as each module is read. Each must find its text: a patch that silently
// stopped matching would publish a page that asks for files that are not there.
const GZIP_OFF='const GZIPPED = false;',PACK_PATH='assets/models/user-sets/sets/',DRAFTS='export const COPY_VARIANTS =';
const gzipSwitch=new Set(),packUsers=new Set(),kept=new Set(),injected=new Map();
const linkedSheets=new Set([...page.matchAll(/<link\b[^>]*>/g)].map(([tag])=>attribute(tag,'rel')==='stylesheet'&&attribute(tag,'href')).filter(href=>/^\.\/[\w./-]+\.css$/.test(href||'')).map(href=>path.posix.normalize(href)));
// A stylesheet a script adds to the page itself. One the page also links keeps its name (the script looks for that
// link before adding its own); any other is published under its hash, like the bundled sheet.
const injectedSheet=rel=>{if(!injected.has(rel))injected.set(rel,(async()=>{
  if(linkedSheets.has(rel)){await copy(rel);return rel;}
  const css=await fingerprintFonts(strip(await fs.readFile(path.join(source,rel),'utf8')).trim()+'\n',path.posix.dirname(rel)),named=rel.replace(/\.css$/,`-${hash(css).slice(0,12)}.css`);
  await fs.mkdir(path.dirname(path.join(out,named)),{recursive:true});await fs.writeFile(path.join(out,named),css);return named;
})());return injected.get(rel);};
const URL_REFERENCE=/new URL\(\s*(['"])(\.\.?\/[^'"]*)\1\s*,\s*import\.meta\.url\s*\)/g;
function oceanModules({lazy,defaults,found}){return {name:'ocean-modules',setup(build){
  build.onResolve({filter:/^ocean:entry$/},()=>({path:'ocean-entry.js',namespace:'ocean'}));
  build.onLoad({filter:/.*/,namespace:'ocean'},()=>({contents:entries.map(src=>`import ${JSON.stringify(src)};`).join('\n'),resolveDir:source,loader:'js'}));
  build.onResolve({filter:/^\.\.?\//},args=>{if(args.kind==='entry-point')return;const rel=posix(path.relative(source,path.resolve(args.resolveDir,args.path)));if(PUBLIC_MODULES.has(rel)){kept.add(rel);return {path:'./'+rel,external:true};}if(args.kind==='dynamic-import'){found.lazy.add(rel);if(lazy.has(rel))return {path:rel,namespace:'ocean-lazy'};}});
  build.onLoad({filter:/.*/,namespace:'ocean-lazy'},args=>({contents:`import 'ocean:entry';\nexport*from ${JSON.stringify('./'+args.path)};${defaults.has(args.path)?`\nexport{default}from ${JSON.stringify('./'+args.path)};`:''}`,resolveDir:source,loader:'js'}));
  build.onLoad({filter:/\.js$/,namespace:'file'},async args=>{
    const rel=posix(path.relative(source,args.path)),directory=path.posix.dirname(rel);let code=await fs.readFile(args.path,'utf8');
    if(code.includes(GZIP_OFF)){code=code.replace(GZIP_OFF,GZIP_OFF.replace('false','true'));gzipSwitch.add(rel);}
    if(code.includes(PACK_PATH)){code=code.replaceAll(PACK_PATH,`assets/models/user-sets/${packVersion}/sets/`);packUsers.add(rel);}
    // Keep approved baseline narratives; omit the copy-review draft alternatives (the last export of the file).
    if(rel==='portfolio-content.js'&&code.includes(DRAFTS))code=code.slice(0,code.indexOf(DRAFTS))+DRAFTS+' {};\n';
    // A file named beside the module. The chunk that holds this code sits at the site root, so the name is rewritten
    // from there; a worker's script becomes an entry of this bundle (below), an injected stylesheet its hashed copy,
    // and anything else must be a file the build publishes.
    if(/\bnew\s+(?:Shared)?Worker\(\s*['"`]/.test(code))throw Error(`${rel}: start a worker with new Worker(new URL('./name.js', import.meta.url)): its script is then bundled and published`);
    const references=[...code.matchAll(URL_REFERENCE)];
    if(directory!=='.'&&/\bimport\.meta\.url\b/.test(code)&&code.replace(URL_REFERENCE,'').includes('import.meta.url'))throw Error(`${rel}: import.meta.url outside the site root would point somewhere else once bundled`);
    for(const match of references.reverse()){
      const target=path.posix.normalize(path.posix.join(directory,match[2])),worker=/\bnew\s+(?:Shared)?Worker\(\s*$/.test(code.slice(0,match.index));
      let named=target;
      if(worker){if(target.includes('/')||!target.endsWith('.js'))throw Error(`${rel}: a worker's script must be a module beside the page (${match[2]})`);found.workers.add(target);}
      else if(target.endsWith('.css'))named=await injectedSheet(target);
      else if(!target.endsWith('/')&&!await exists(path.join(out,target)))throw Error(`${rel}: new URL('${match[2]}', import.meta.url) names a file the build does not publish`+(target.endsWith('.js')?'; import() it with a literal path and it becomes a chunk':''));
      code=code.slice(0,match.index)+`new URL(${JSON.stringify('./'+named)},import.meta.url)`+code.slice(match.index+match[0].length);
    }
    return {contents:code,loader:'js'};
  });
}};}
// Two things are only known once the graph has been read, so the bundle is made again when they are:
// - A worker's script (new Worker(new URL('./x.js', import.meta.url))) keeps its address too, as one more entry of
//   this bundle: a few bytes at that address that import the chunks the page has already fetched. Measured against the
//   alternative, a self-contained file for the worker: the vendored three.js is already minified and sheds little when
//   bundled, so the shore worker's own copy came to 405 KB (102 KB gzipped) downloaded on top of the page's, where
//   this downloads nothing twice.
// - A module that only the ocean asks for with import() is asked for through two lines that import the ocean's entry
//   first and then pass the module's exports on. In the page that import is a no-op (the entry is what asked); to
//   esbuild it says that everything the page runs at the start is shared with every such chunk alike, so it all stays
//   in one chunk, in the order the page's script tags ran it. Without it, each module a lazy chunk shares with the
//   page is cut into a chunk of its own and runs ahead of the rest, which is a dozen more requests and, for a module
//   that reads what an earlier script set up, a different order. Modules the reading pages or a worker can reach
//   (submissions.js, through /analytics.js) are asked for as written: they must never pull the ocean in. Those, and
//   what the worker shares with the page (three.js, the shore), are the only code that runs ahead of the first tag.
const options={bundle:true,splitting:true,format:'esm',platform:'browser',target:'es2022',minifyWhitespace:true,minifySyntax:true,legalComments:'inline',charset:'utf8',outdir:out,absWorkingDir:source,entryNames:'[name]-[hash]',chunkNames:'[name]-[hash]',metafile:true,write:false,logLevel:'warning'};
const reach=(inputs,roots)=>{const seen=new Set(),queue=[...roots];while(queue.length){const file=queue.pop();if(seen.has(file)||!inputs[file])continue;seen.add(file);for(const item of inputs[file].imports)if(!item.external)queue.push(item.path);}return seen;};
const same=(a,b)=>a.size===b.size&&[...a].every(item=>b.has(item));
let bundle,workers=new Set(),lazy=new Set();const defaults=new Set();
for(let pass=0;;pass++){
  const found={workers:new Set(),lazy:new Set()},named=[...new Set([...stable,...workers])];
  bundle=await esbuild.build({...options,entryPoints:{ocean:'ocean:entry',...Object.fromEntries(named.map(name=>[name.replace(/\.js$/,''),path.join(source,name)]))},plugins:[oceanModules({lazy,defaults,found})]});
  for(const info of Object.values(bundle.metafile.outputs))if(info.entryPoint&&info.exports.includes('default'))defaults.add(info.entryPoint);
  const foreign=reach(bundle.metafile.inputs,[...stable,...found.workers]),oceanOnly=new Set([...found.lazy].filter(name=>!foreign.has(name)));
  if(same(workers,found.workers)&&same(lazy,oceanOnly))break;
  if(pass>4)throw Error('The bundle did not settle: its workers or lazy modules change each time it is made');
  workers=found.workers;lazy=oceanOnly;
}
for(const name of workers)if(!stable.includes(name))stable.push(name);
// esbuild calls every chunk that is not an entry "chunk". Each takes the name of the first module in it instead (the
// one holding the page's own scripts: "ocean"), so the network panel and an error report say which code it is:
// health-report.js sends the file name of a script that threw. The hash stays esbuild's, so the name still changes
// whenever the chunk, or a chunk it imports, does.
const renames=new Map();
for(const [file,info] of Object.entries(bundle.metafile.outputs)){
  const base=path.basename(file),hashed=base.match(/^chunk-([0-9A-Z]{8})\.js$/),inputs=Object.keys(info.inputs);if(!hashed)continue;
  const name=inputs.some(input=>input.startsWith('ocean:'))?'ocean':path.posix.basename(inputs[0]??'chunk').replace(/(?:\.min)?\.js$/,'').replace(/[^\w.-]+/g,'-');
  renames.set(base,`${name}-${hashed[1]}.js`);
}
const renamed=text=>{for(const [from,to] of renames)text=text.replaceAll(from,to);return text;};
const metafile=JSON.parse(renamed(JSON.stringify(bundle.metafile)));
for(const file of bundle.outputFiles)await fs.writeFile(path.join(out,renamed(path.basename(file.path))),renamed(file.text));
if(gzipSwitch.size!==1)throw Error(`"${GZIP_OFF}" should be in exactly one published module (assets.js); found in ${[...gzipSwitch].join(', ')||'none'}`);
if(!packUsers.size)throw Error(`No published module names the creature pack (${PACK_PATH}): its versioned folder would never be asked for`);
if(process.env.BUILD_METAFILE)await fs.writeFile(process.env.BUILD_METAFILE,JSON.stringify(metafile));
for(const rel of kept)await copy(rel);
const chunks=new Map(Object.entries(metafile.outputs).map(([file,info])=>[path.basename(file),info]));
const entryChunk=name=>{const found=[...chunks].filter(([file,info])=>info.entryPoint&&new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}-[0-9A-Z]{8}\\.js$`).test(file));if(found.length!==1)throw Error(`Expected one bundled entry for ${name}, found ${found.length}`);return found[0][0];};
// A module with a fixed address: its entry chunk takes the plain name (it is a few re-exports of the hashed chunk the
// ocean shares, so both sites run the one copy), unless another chunk imports it by its hashed name.
for(const name of stable){
  const file=entryChunk(name.replace(/\.js$/,'')),info=chunks.get(file);
  if([...chunks].some(([other,chunk])=>other!==file&&chunk.imports.some(item=>path.basename(item.path)===file)))await fs.writeFile(path.join(out,name),`export*from"./${file}";${info.exports.includes('default')?`export{default}from"./${file}";`:''}\n`);
  else{await fs.rename(path.join(out,file),path.join(out,name));chunks.delete(file);chunks.set(name,info);}
}
// Everything the entry imports statically, deepest first: preloaded, so the whole graph downloads at once instead of
// one level of imports per round trip. Chunks behind a dynamic import() are left to be asked for.
// (When lazy chunks import the entry, esbuild keeps the page's code in a chunk they can share and leaves at the entry's
// own name a line that imports it, and again what it imports: the page then asks for that chunk itself, one request
// fewer.)
let oceanEntry=entryChunk('ocean');const preload=new Map();
{const statics=file=>(chunks.get(file)?.imports??[]).filter(item=>item.kind==='import-statement').map(item=>item.external?item.path:path.basename(item.path));
 const closure=(file,seen=new Set())=>{for(const next of statics(file))if(!seen.has(next)){seen.add(next);closure(next,seen);}return seen;};
 const stub=chunks.get(oceanEntry),home=[...chunks].find(([,chunk])=>Object.keys(chunk.inputs).some(input=>input.startsWith('ocean:')))?.[0];
 const imported=[...chunks].some(([,chunk])=>chunk.imports.some(item=>path.basename(item.path)===oceanEntry));
 if(home&&home!==oceanEntry&&!imported&&!Object.keys(stub.inputs).length&&!stub.exports.length&&statics(oceanEntry)[0]===home&&statics(oceanEntry).every(file=>file===home||closure(home).has(file))){await fs.rm(path.join(out,oceanEntry));chunks.delete(oceanEntry);oceanEntry=home;}}
(function walk(file,level){if(level>40||(preload.get(file)??-1)>=level)return;preload.set(file,level);const info=chunks.get(file);if(!info)return;for(const item of info.imports)if(item.kind==='import-statement')walk(item.external?path.posix.normalize(item.path):path.basename(item.path),level+1);})(oceanEntry,0);
for(const file of preload.keys())if(!await exists(path.join(out,file)))throw Error(`The ocean entry imports ${file}, which was not published`);

// ---- The ocean page ------------------------------------------------------------------------------------------------
// The published page's head (ocean-refined/index.html keeps its separate files, which is how they are edited):
// - The render-blocking stylesheets become one file, in the same order and without comments (a sheet for one medium is
//   wrapped in that @media; print blocks nothing and stays apart): one request before the first paint instead of
//   eighteen, which on a phone's network is several round trips. It is named by its own hash, like the chunks.
// - The page's module scripts become the one bundled entry, and the modulepreload list is written from the bundle
//   (the list kept by hand in index.html names the source files and is dropped).
async function bundleHead(html){
  const sheets=[];
  html=html.replace(/([ \t]*)(<link\b[^>]*>)([ \t]*\n?)/g,(line,indent,tag)=>{
    if(attribute(tag,'rel')==='modulepreload')return '';
    const href=attribute(tag,'href')||'',media=attribute(tag,'media')||'all';
    // Only sheets beside the page: their url()s stay right in a bundle beside it.
    if(attribute(tag,'rel')!=='stylesheet'||!/^\.\/[\w.-]+\.css$/.test(href)||!['all','screen'].includes(media))return line;
    sheets.push({href,media});return sheets.length===1?`${indent}<!--site-css-->\n`:'';
  });
  if(sheets.length){
    let css='';
    for(const {href,media} of sheets){const text=strip(await fs.readFile(path.join(source,href),'utf8')).trim();css+=media==='all'?text+'\n':`@media ${media}{\n${text}\n}\n`;}
    css=await fingerprintFonts(css);
    const name=`site-${hash(css).slice(0,12)}.css`;await fs.writeFile(path.join(out,name),css);
    html=html.replace('<!--site-css-->',`<link rel="stylesheet" href="./${name}">`);
  }
  // A sheet the page links but the bundle leaves apart (print) is published as it is.
  for(const rel of linkedSheets)if(!sheets.some(({href})=>path.posix.normalize(href)===rel))await copy(rel);
  let placed=false;
  html=html.replace(/([ \t]*)(<script\b[^>]*>)(\s*<\/script>[ \t]*\n?)/g,(line,indent,tag,rest)=>{
    if(attribute(tag,'type')!=='module'||!entries.includes(attribute(tag,'src')))return line;
    if(placed)return '';placed=true;return `${indent}<script type="module" src="./${oceanEntry}">${rest}`;
  });
  if(!placed)throw Error('ocean.html: the bundled entry script was not placed');
  const preloads=[...preload].sort((a,b)=>b[1]-a[1]).map(([file])=>`<link rel="modulepreload" href="./${file}">`);
  return swap(html,/<\/head>/g,`\n  ${preloads.join('\n  ')}\n</head>`,'</head>');
}
// A change to the page that must happen exactly once: when the source stops matching, the build stops instead of
// publishing a page without it (a reworded sentence once would have dropped the no-JavaScript link silently).
function swap(text,pattern,replacement,what,count=1){let found=0;const next=text.replace(pattern,()=>{found++;return replacement;});if(found!==count)throw Error(`ocean.html: expected ${count} × ${what}, found ${found}`);return next;}
const escapeAttribute=value=>value.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
// The ocean page's name and summary (the shared positioning: the reading site's description, and for the ocean the
// invitation after it). Written over whatever the source page says, so the published page cannot drift from them.
const OCEAN_TITLE='Ocean portfolio · Anshul Ramprasad';
const OCEAN_DESCRIPTION='I lead product for Rae, an enterprise AI sales platform with 350+ registered users at CelcomDigi, and build AI tools around how people work. Read the work, or dive in.';
{const route='/ocean.html',image=`${siteURL}/assets/portfolio/home-page.png`;
 let html=page;
 html=swap(html,/<title>[^<]*<\/title>/g,`<title>${escapeAttribute(OCEAN_TITLE)}</title>`,'<title>');
 html=swap(html,/<meta\b[^>]*\sname=["']description["'][^>]*>/g,`<meta name="description" content="${escapeAttribute(OCEAN_DESCRIPTION)}">`,'<meta name="description">');
 // Sharing and canonical tags are the build's alone: any the source carries would say something else.
 html=html.replace(/[ \t]*<(?:meta\b[^>]*\s(?:property=["']og:|name=["']twitter:)|link\b[^>]*\srel=["']canonical["'])[^>]*>[ \t]*\n?/g,'');
 html=swap(html,/<\/head>/g,`<link rel="canonical" href="${siteURL}${route}"><meta property="og:title" content="${escapeAttribute(OCEAN_TITLE)}"><meta property="og:description" content="${escapeAttribute(OCEAN_DESCRIPTION)}"><meta property="og:type" content="website"><meta property="og:url" content="${siteURL}${route}"><meta property="og:image" content="${image}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${image}"><style>.launch-profile{display:none;position:fixed;left:24px;bottom:80px;z-index:12;padding:10px 15px;border-radius:24px;background:#e9f8f4e6;color:#173f49;font:14px Outfit,sans-serif;text-decoration:none}body[data-submerged="true"] .launch-profile{display:none}body[data-fallback="true"] .launch-profile{display:block}body[data-submerged="true"] .hero{visibility:hidden!important}@media(max-width:600px){.launch-profile{bottom:112px;left:24px}}</style></head>`,'</head>');
 // The way out when the ocean cannot run: shown if WebGL fails, and in place of the page without JavaScript. Straight
 // to the reading site's address, as are the page's own links to it (profile.html is an alias that only redirects).
 html=swap(html,/<\/body>/g,'<a class="launch-profile" href="/">Read without 3D ↗</a></body>','</body>');
 html=swap(html,/<noscript>(?:(?!<\/noscript>)[\s\S])*\bclass="fallback"(?:(?!<\/noscript>)[\s\S])*<\/noscript>/g,'<noscript><p class="fallback"><a href="/">Read the portfolio without the 3D ocean.</a></p></noscript>','<noscript> holding the .fallback line');
 html=html.replaceAll('href="./profile.html"','href="/"');
 await fs.writeFile(path.join(out,'ocean.html'),await fingerprintFonts(await bundleHead(html)));}

// ---- Every page -----------------------------------------------------------------------------------------------------
// The sheets and pages written above by other hands (the reading site's renderers) get the same two promises:
// - a font is asked for by its hashed name;
// - a ?v= on a local script or sheet is the hash of the file as published, so the host may cache that address for good.
// Sheets go first: a font's new name changes the sheet's bytes, and the page's ?v= must be of those.
{const files=await published(),restamp=async(html,directory)=>{
   const stamps=new Map();
   for(const [whole,reference] of html.matchAll(/([^\s"'()=,?]+\.(?:js|css))\?v=[0-9a-f]{12}\b/g)){const bytes=await fs.readFile(path.join(out,reference.startsWith('/')?reference.slice(1):path.posix.join(directory,reference))).catch(()=>null);if(bytes)stamps.set(whole,`${reference}?v=${hash(bytes).slice(0,12)}`);}
   return html.replace(/[^\s"'()=,?]+\.(?:js|css)\?v=[0-9a-f]{12}\b/g,whole=>stamps.get(whole)??whole);
 };
 for(const file of files)if(/\.css$/.test(file)&&!/-[0-9a-f]{12}\.css$/.test(file)){const target=path.join(out,file),text=await fs.readFile(target,'utf8'),next=await fingerprintFonts(text,path.posix.dirname(file));if(next!==text)await fs.writeFile(target,next);}
 for(const file of files)if(/\.html$/.test(file)){const target=path.join(out,file),text=await fs.readFile(target,'utf8'),next=await restamp(await fingerprintFonts(text,path.posix.dirname(file)),path.posix.dirname(file));if(next!==text)await fs.writeFile(target,next);}
 // Only the hashed copies are asked for now; a font no sheet names is not published at all.
 for(const file of files)if(/\.woff2$/.test(file)&&!HASHED_FONT.test(file))await fs.rm(path.join(out,file));
 // Files the renderers still write that nothing published names: the hero's retired video encodings (the hero is a
 // still drawn into a canvas) and the stylesheet of the retired reading design. Kept the moment something names them.
 const text=(await Promise.all((await published()).filter(file=>/\.(?:html|css|js)$/.test(file)).map(file=>fs.readFile(path.join(out,file),'utf8')))).join('\n');
 for(const file of files)if((/^assets\/daybreak\/daybreak-media\/[^/]+\.(?:mp4|webm)$/.test(file)||file==='portfolio-reading.css')&&!text.includes(path.posix.basename(file)))await fs.rm(path.join(out,file));}

await fs.writeFile(path.join(out,'robots.txt'),`User-agent: *\nAllow: /\nSitemap: ${siteURL}/sitemap.xml\n`);
await fs.writeFile(path.join(out,'sitemap.xml'),`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[...reading.routes,...daybreakRoutes].map(route=>`<url><loc>${siteURL}${route}</loc></url>`).join('')}</urlset>`);
const functions={'api/ask.mjs':{maxDuration:45,supportsCancellation:true}};
await fs.writeFile(path.join(launch,'vercel.json'),JSON.stringify({$schema:'https://openapi.vercel.sh/vercel.json',framework:null,buildCommand:'npm run build',installCommand:'npm install --omit=dev',outputDirectory:'dist',functions,headers:hostHeaderRules()},null,2)+'\n');
const files=[];for(const file of await published())files.push({file,bytes:(await fs.stat(path.join(out,file))).size});
const size=file=>files.find(item=>item.file===file)?.bytes??0,scripts=[...chunks.keys()].filter(file=>/-[0-9A-Z]{8}\.js$/.test(file));
await fs.writeFile(path.join(launch,'build-report.json'),JSON.stringify({generatedAt:new Date().toISOString(),files:files.length,bytes:files.reduce((n,f)=>n+f.bytes,0),
  ocean:{entry:oceanEntry,preloaded:[...preload.keys()],preloadedBytes:[...preload.keys()].reduce((n,file)=>n+size(file),0),lazy:scripts.filter(file=>!preload.has(file)),workers:[...workers]},
  largest:[...files].sort((a,b)=>b.bytes-a.bytes).slice(0,10)},null,2));console.log(JSON.stringify({files:files.length,MB:files.reduce((n,f)=>n+f.bytes,0)/1e6}));
