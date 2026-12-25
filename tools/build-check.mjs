import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {checkPortfolioPages} from './check-portfolio-pages.mjs';
import {SITE_URL} from './site-identity.mjs';
import {hostHeaderRules,cacheRulesFor,headersFor,IMMUTABLE,REVALIDATE} from './host-headers.mjs';
import {SPECIES,creatureGeometry} from '../ocean-refined/creature-species.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const run=file=>{const result=spawnSync(process.execPath,[path.join(root,file)],{cwd:root,encoding:'utf8'});assert.equal(result.status,0,result.stderr);};
await fs.mkdir(path.join(root,'dist'),{recursive:true});
await fs.writeFile(path.join(root,'dist/retired-test-model.glb'),'stale');run('tools/build.mjs');
await assert.rejects(fs.access(path.join(root,'dist/retired-test-model.glb')));
await assert.rejects(fs.access(path.join(root,'dist/creature-pack.js')));
await assert.rejects(fs.access(path.join(root,'dist/assets/models/creatures')));
await fs.mkdir(path.join(root,'.vercel/output/static'),{recursive:true});
await fs.writeFile(path.join(root,'.vercel/output/static/retired-test-model.glb'),'stale');run('tools/prepare-output.mjs');
await assert.rejects(fs.access(path.join(root,'.vercel/output/static/retired-test-model.glb')));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const dist=path.join(root,'dist'),read=file=>fs.readFile(path.join(dist,file),'utf8'),has=file=>fs.access(path.join(dist,file)).then(()=>true,()=>false);
async function walk(dir=dist,found=[]){for(const item of await fs.readdir(dir,{withFileTypes:true})){const file=path.join(dir,item.name);if(item.isDirectory())await walk(file,found);else found.push(path.relative(dist,file).replaceAll('\\','/'));}return found;}
const files=await walk(),attribute=(tag,name)=>tag.match(new RegExp(`\\s${name}=["']([^"']*)["']`))?.[1];
// The ocean's scripts as published: the bundle's chunks beside the page, and the few modules with a fixed address.
const scripts=new Map();for(const file of files)if(/^[^/]+\.js$/.test(file))scripts.set(file,await read(file));
const HASHED=/^[\w.-]+-[0-9A-Z]{8}\.js$/,local=specifier=>path.posix.normalize(specifier);
// What a script imports: the import and re-export statements esbuild writes at the top of a chunk, and import() anywhere.
function imports(code){
  const found={statics:[],lazy:[...code.matchAll(/\bimport\(\s*(["'])(\.\.?\/[^"']+)\1\s*\)/g)].map(match=>local(match[2]))};
  for(let rest=code,match;(match=rest.match(/^\s*(?:import\s*(?:[\w$]+\s*,?\s*)?(?:\{[^}]*\}|\*\s*as\s+[\w$]+)?\s*(?:from\s*)?|export\s*(?:\*|\{[^}]*\})\s*from\s*)(["'])([^"']+)\1;?/));rest=rest.slice(match[0].length))found.statics.push(local(match[2]));
  return found;
}
const closure=(file,seen=new Set())=>{if(seen.has(file))return seen;seen.add(file);for(const next of imports(scripts.get(file)??'').statics)closure(next,seen);return seen;};
// The imported coral habitats and their prepared cache are retired: none of it may ship.
await assert.rejects(fs.access(path.join(root,'dist/assets/models/prepared-corals')));
for(const file of ['coral_anker_kleur.glb','coral_visnet_gezond_fish.glb'])await assert.rejects(fs.access(path.join(root,'dist/assets/models',file)));
// The creature pack sits in one folder named by its own hash, and that is the only address the scripts ask for.
const versions=(await fs.readdir(path.join(dist,'assets/models/user-sets'))).filter(name=>/^v-[a-f0-9]{16}$/.test(name));assert.equal(versions.length,1,'expected one versioned model pack');
const version=versions[0];const packs=path.join(root,'dist/assets/models/user-sets',version,'sets/creature-set');const manifest=JSON.parse(await fs.readFile(path.join(packs,'manifest.json')));assert.deepEqual(manifest.creatures.map(item=>item.id).sort(),SPECIES.map(item=>item.id).sort(),'the exported pack must contain every runtime species exactly once');for(const item of manifest.creatures){await fs.access(path.join(packs,item.file));assert.deepEqual(gunzipSync(await fs.readFile(path.join(packs,item.file+'.gz'))),await fs.readFile(path.join(packs,item.file)),`${item.file}.gz does not inflate to the model`);}
{const on=[...scripts].filter(([,code])=>/\bGZIPPED\s*=\s*(?:!0|true)\b/.test(code)),off=[...scripts].filter(([,code])=>/\bGZIPPED\s*=\s*(?:!1|false)\b/.test(code));
 assert.equal(on.length,1,'exactly one published script should read the gzipped models');assert.deepEqual(off,[],'a published script still reads the plain models');}
// Editor exports in the repo may be older. Every published shape must
// match the live model recipe, not merely have the same file name.
assert.equal(manifest.faceted,true,'runtime would rebuild the packed creatures');
for(const item of manifest.creatures){
  const model=await fs.readFile(path.join(packs,item.file));
  const gltf=JSON.parse(model.subarray(20,20+model.readUInt32LE(12)).toString());
  const position=gltf.meshes[0].primitives[0].attributes.POSITION;
  const expected=creatureGeometry(item.id,{lod:0}).attributes.position.count;
  assert.equal(gltf.accessors[position].count,expected,item.id+' full mesh differs from studio');
}
// The schooling fish take their skins from the same files as the creature loader, and the corals sit beside them: the
// same versioned folder, wherever the bundle put the code.
for(const set of ['creature-set','coral-set'])assert.ok([...scripts.values()].some(code=>code.includes(`assets/models/user-sets/${version}/sets/${set}/`)),`no published script points at the versioned ${set}`);
for(const [file,code] of scripts)assert.ok(!code.includes('assets/models/user-sets/sets/'),`${file} asks for the unversioned model pack`);
// ---- The ocean page's scripts --------------------------------------------------------------------------------------
// One module script, the bundle's hashed entry; everything it imports statically is a hashed chunk beside it (public
// configuration apart, which keeps its address) and is preloaded, no more and no less.
const page=await read('ocean.html'),source=await fs.readFile(path.join(root,'ocean-refined/index.html'),'utf8');
const moduleScripts=[...page.matchAll(/<script\b[^>]*>/g)].map(([tag])=>attribute(tag,'type')==='module'&&attribute(tag,'src')).filter(Boolean);
assert.equal(moduleScripts.length,1,'the page should load one bundled entry script');
const entry=local(moduleScripts[0]);assert.match(entry,HASHED,'the entry script is not named by its hash');assert.ok(scripts.has(entry),`${entry} was not published`);
const graph=closure(entry);
for(const file of graph)assert.ok(HASHED.test(file)||file==='services-config.js',`the page still asks for the unbundled module ${file}`);
const preloaded=[...page.matchAll(/<link\b[^>]*>/g)].filter(([tag])=>attribute(tag,'rel')==='modulepreload').map(([tag])=>local(attribute(tag,'href')));
assert.deepEqual([...preloaded].sort(),[...graph].sort(),'the modulepreload list is not what the entry imports statically');
// The source page's separate scripts are what the entry holds: none is asked for by its own name.
for(const [tag] of source.matchAll(/<script\b[^>]*>/g)){const src=attribute(tag,'type')==='module'&&attribute(tag,'src');if(src)assert.ok(!page.includes(`src="${src}"`),`${src} is still a script of the published page`);}
// Every file a published script names is there: chunks it imports now or later, and files it finds beside itself.
const workers=new Set();
for(const [file,code] of scripts){
  const {statics,lazy}=imports(code);
  for(const name of [...statics,...lazy])assert.ok(scripts.has(name)||await has(name),`${file} imports ${name}, which was not published`);
  for(const match of code.matchAll(/new URL\(\s*(["'])(\.\.?\/[^"']*)\1\s*,\s*import\.meta\.url\s*\)/g)){
    const name=local(match[2]);assert.ok(await has(name),`${file} looks for ${name}, which was not published`);
    if(/\bnew\s+(?:Shared)?Worker\(\s*$/.test(code.slice(0,match.index)))workers.add(name);
  }
}
// A worker starts from its own address and runs what it shares with the page, never the page's own scripts (they
// reach for the document); the same holds for the modules the reading pages load by a fixed address.
assert.ok(workers.size>0,'the shore worker is no longer started from a published script');
const fixed=[...scripts.keys()].filter(file=>!HASHED.test(file)&&file!=='services-config.js');
for(const file of fixed)assert.ok(!closure(file).has(entry),`${file} would load the whole ocean`);
for(const file of workers)assert.ok(fixed.includes(file),`the worker script ${file} should keep its plain address`);
// A module with a plain name is there because something asks for it by that name; a source module published as it is
// would be a second copy of code the bundle already holds.
{const pages=(await Promise.all(files.filter(file=>/\.html$/.test(file)||/^assets\/daybreak\/.*\.js$/.test(file)).map(read))).join('\n');
 for(const file of fixed)assert.ok(workers.has(file)||pages.includes(`/${file}`),`${file} is published under its own name but nothing asks for it`);
 for(const file of files)if(/\.html$/.test(file)&&file!=='ocean.html')assert.ok(!(await read(file)).includes(entry),`${file} names the ocean's entry script`);}
// Everything the published page names beside itself is there (check-portfolio-pages.mjs does the same for the
// reading pages).
for(const [,reference] of page.matchAll(/\b(?:href|src)="(\.\/[^"#?]+)[^"]*"/g))assert.ok(await has(local(reference)),`ocean.html names ${reference}, which was not published`);
// The copy-review drafts (COPY_VARIANTS) are cut from the published content.
for(const [file,code] of scripts)assert.ok(!code.includes('COPY_VARIANTS'),`${file} carries the copy-review drafts`);

// ---- The ocean page's styles and fonts -----------------------------------------------------------------------------
// The published page links one bundled stylesheet (print apart) that holds every sheet of the source page, in order.
// Fonts are published only under hashed names, and every sheet and page asks for them by those names.
const linked=[...page.matchAll(/<link\b[^>]*>/g)].filter(([tag])=>attribute(tag,'rel')==='stylesheet'&&attribute(tag,'media')!=='print').map(([tag])=>local(attribute(tag,'href')));
assert.equal(linked.length,1,'the page should link exactly one bundled stylesheet');assert.match(linked[0],/^site-[0-9a-f]{12}\.css$/);
const bundle=await read(linked[0]),uncomment=css=>css.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|\/\*[\s\S]*?\*\//g,(match,string)=>string||'').replace(/\s+/g,' ').trim();
assert.equal(linked[0],`site-${digest(bundle).slice(0,12)}.css`,'the bundled stylesheet is not named by its own bytes');
let cursor=0;const flat=uncomment(bundle).replace(/-[0-9a-f]{12}(\.woff2)\b/g,'$1');
for(const [tag] of source.matchAll(/<link\b[^>]*>/g)){
  const href=attribute(tag,'href');if(attribute(tag,'rel')!=='stylesheet'||!/^\.\/[\w.-]+\.css$/.test(href||''))continue;
  if(attribute(tag,'media')==='print'){assert.match(page,new RegExp(`media="print" href="${href.replaceAll('.','\\.')}"`));assert.ok(await has(local(href)),`${href} was not published`);continue;}
  const at=flat.indexOf(uncomment(await fs.readFile(path.join(root,'ocean-refined',href),'utf8')),cursor);assert.ok(at>=cursor,`${href} missing from the bundle or out of order`);cursor=at;
}
for(const file of files)if(file.endsWith('.woff2'))assert.match(file,/-[0-9a-f]{12}\.woff2$/,`${file} is published under a name the host cannot cache for good`);
for(const file of files)if(/\.(?:css|html)$/.test(file))for(const [reference] of (await read(file)).matchAll(/[^\s"'()=,]+\.woff2\b/g)){
  const target=reference.startsWith('/')?reference.slice(1):path.posix.join(path.posix.dirname(file),reference);
  assert.ok(await has(target),`${file} asks for the font ${reference}, which was not published`);
}
// A ?v= on a local script or sheet is the hash of the file as published: the host caches that address for good.
let stamped=0;
for(const file of files)if(file.endsWith('.html'))for(const [,reference,stamp] of (await read(file)).matchAll(/["'(]([^\s"'()=,?]+\.(?:js|css))\?v=([0-9a-f]{12})\b/g)){
  const target=reference.startsWith('/')?reference.slice(1):path.posix.join(path.posix.dirname(file),reference);
  assert.equal(stamp,digest(await fs.readFile(path.join(dist,target))).slice(0,12),`${file}: stale ?v= on ${reference}`);stamped++;
}
assert.ok(stamped>0,'no reading page stamps its scripts and sheets with ?v=');
// The page says what it is in the words the reading site uses, once, and offers the way out without the 3D ocean.
{const one=(pattern,what)=>{const found=[...page.matchAll(pattern)];assert.equal(found.length,1,`ocean.html should have one ${what}`);return found[0][1];};
 const title=one(/<title>([^<]*)<\/title>/g,'<title>'),description=one(/<meta name="description" content="([^"]*)">/g,'description');
 assert.equal(title,'Ocean portfolio · Anshul Ramprasad');assert.equal(one(/<meta property="og:title" content="([^"]*)">/g,'og:title'),title);
 assert.equal(one(/<meta property="og:description" content="([^"]*)">/g,'og:description'),description);assert.ok(description.endsWith('Read the work, or dive in.'),'the ocean description lost its invitation');
 assert.equal(one(/<link rel="canonical" href="([^"]*)">/g,'canonical'),`${SITE_URL}/ocean.html`);
 assert.ok([...page.matchAll(/<noscript>([\s\S]*?)<\/noscript>/g)].some(([,inside])=>/class="fallback"><a href="\/">/.test(inside)),'without JavaScript the page offers no way to the reading site');
 assert.ok(page.includes('<a class="launch-profile" href="/">'),'the fallback link to the reading site is missing');assert.ok(!page.includes('profile.html'),'the page still links the alias that only redirects');}

// ---- What the host is told to cache ---------------------------------------------------------------------------------
// vercel.json is the policy in host-headers.mjs; every published file gets its Cache-Control from at most one rule,
// and the deploy fallback's routes (prepare-output.mjs) give every file the same headers.
const rules=hostHeaderRules(),routes=JSON.parse(await fs.readFile(path.join(root,'.vercel/output/config.json'),'utf8')).routes.filter(route=>route.headers&&route.continue);
assert.deepEqual(JSON.parse(await fs.readFile(path.join(root,'vercel.json'),'utf8')).headers,rules,'vercel.json is not the policy the build check reads');
assert.ok((await fs.readFile(path.join(root,'vercel.json'),'utf8')).endsWith('}\n'),'vercel.json should end with one newline');
const queryMatches=(search,{type,key,value})=>{assert.equal(type,'query');const query=new URLSearchParams(search);return query.has(key)&&(value===undefined||new RegExp(`^${value}$`).test(query.get(key)));};
const routed=(pathname,search)=>Object.fromEntries(routes.filter(route=>new RegExp(route.src).test(pathname)&&(route.has??[]).every(item=>queryMatches(search,item))&&!(route.missing??[]).some(item=>queryMatches(search,item))).flatMap(route=>Object.entries(route.headers)));
const cached=(file,search='')=>{
  const pathname='/'+file,matching=cacheRulesFor(rules,pathname,search);
  assert.ok(matching.length<=1,`${pathname}${search} takes Cache-Control from ${matching.length} rules`);
  assert.deepEqual(routed(pathname,search),headersFor(rules,pathname,search),`${pathname}${search}: the deploy fallback's routes send other headers`);
  // The host may compare paths without regard to case: a name must not earn a year's caching only when read that way.
  for(const rule of rules)if(rule.headers.some(header=>header.value===IMMUTABLE))assert.equal(new RegExp(`^${rule.source}$`,'i').test(pathname),new RegExp(`^${rule.source}$`).test(pathname),`${pathname} would match ${rule.source} if case were ignored`);
  return matching[0]?.headers[0].value;
};
let immutable=0;
for(const file of files){
  const policy=cached(file),versioned=/^assets\/(?!models\/user-sets\/v-).*\.(?:js|css)$/.test(file)&&cached(file,'?v=0123456789ab');
  const named=HASHED.test(file)||/^[\w.-]+-[0-9a-f]{12}\.css$/.test(file)||/^assets\/.*-[0-9a-f]{12}\.(?:woff2|webp)$/.test(file)||file.startsWith(`assets/models/user-sets/${version}/`);
  if(named){assert.equal(policy,IMMUTABLE,`${file} is named by its content but not cached for good`);immutable++;}
  else{assert.notEqual(policy,IMMUTABLE,`${file} could change under its name but is cached for good`);if(/\.(?:js|css|html|json)$/.test(file))assert.equal(policy,REVALIDATE,`${file} is not asked about on every visit`);}
  if(versioned!==false)assert.equal(versioned,IMMUTABLE,`${file}?v= is not cached for good`);
}
for(const file of [...graph].filter(file=>HASHED.test(file)))assert.equal(cached(file),IMMUTABLE);
assert.ok(files.some(file=>/^assets\/portfolio\/responsive\/.*-[0-9a-f]{12}\.webp$/.test(file)),'no content-hashed responsive images were published');
// Nothing ships that no page, sheet or script names: the reading hero's retired video encodings, a stylesheet of a
// retired design. (A sheet a script adds is named in that script.)
{const names=(await Promise.all(files.filter(file=>/\.(?:html|css|js)$/.test(file)).map(read))).join('\n');
 for(const file of files)if(/^[^/]+\.css$/.test(file)||/\.(?:mp4|webm)$/.test(file))assert.ok(names.includes(path.posix.basename(file)),`${file} is published but nothing names it`);}
const chartFolder=path.join(root,'dist/assets/prepared/charts');
const prepared=JSON.parse(await fs.readFile(path.join(chartFolder,'manifest.json'),'utf8'));
for(const {file,width,height} of Object.values(prepared.charts)){
  const bytes=await fs.readFile(path.join(chartFolder,file));
  assert.equal((file.endsWith('.gz')?gunzipSync(bytes):bytes).length,width*height*4,'prepared chart lost pixel data');
}
{const clips=await fs.readdir(path.join(root,'dist/assets/audio/clips'));for(const name of ['breath0.mp3','sea.mp3','whale0.mp3','clicks0.mp3','thunder0.mp3'])assert.ok(clips.includes(name),`sound clip ${name} missing`);await assert.rejects(fs.access(path.join(root,'dist/assets/audio/source')),'sound sources must not ship');}
console.log(`Build checks passed: stale files removed, retired assets excluded, ${manifest.creatures.length} models (gzipped copies exact), imported corals retired, one bundled entry script (${graph.size} files preloaded, ${[...scripts.keys()].filter(file=>HASHED.test(file)&&!graph.has(file)).length} chunks left for later), one bundled stylesheet, ${immutable} files cached for good under one rule each, sound clips without their sources`);

await assert.rejects(fs.access(path.join(root,'dist/assets/models/user-sets/sets')));
const {PORTFOLIO_CONTENT}=await import('../ocean-refined/portfolio-content.js');
console.log('Static portfolio integrity:',await checkPortfolioPages({out:path.join(root,'dist'),content:PORTFOLIO_CONTENT,siteURL:SITE_URL}));
