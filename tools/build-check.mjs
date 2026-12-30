import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {checkPortfolioPages} from './check-portfolio-pages.mjs';
import {SITE_URL} from './site-identity.mjs';
import {comparePacks} from './test-model-packs.mjs';
import {SPECIES,creatureGeometry} from '../ocean-refined/creature-species.js';
import {VISITORS} from '../ocean-refined/user-creature-routes.js';
import {openPack} from '../ocean-refined/pack.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const exported=await fs.mkdtemp(path.join(os.tmpdir(),'ocean-check-'));
const run=file=>{const result=spawnSync(process.execPath,[path.join(root,file)],{cwd:root,encoding:'utf8',env:{...process.env,MODEL_EXPORT:exported}});assert.equal(result.status,0,result.stderr);};
await fs.mkdir(path.join(root,'dist'),{recursive:true});
await fs.writeFile(path.join(root,'dist/retired-test-model.glb'),'stale');run('tools/build.mjs');
await assert.rejects(fs.access(path.join(root,'dist/retired-test-model.glb')));
// This job owns a production build; a private review article cannot leak into it.
const sageDraft = JSON.parse(await fs.readFile(path.join(root,'writing/sage.json'),'utf8'));
const sageNarration = JSON.parse(await fs.readFile(path.join(root,'writing/audio/sage.json'),'utf8'));
if (sageDraft.draft && process.env.BLOG_DRAFTS !== '1' && process.env.VERCEL_ENV !== 'preview') {
  await assert.rejects(fs.access(path.join(root,'dist/blog/sage/index.html')), {code:'ENOENT'});
  for (const track of sageNarration.tracks) {
    assert.match(track.src,/^\/blog\/audio\/sage-[a-f0-9]{64}\.mp3$/);
    await assert.rejects(fs.access(path.join(root,'dist',track.src.slice(1))), {code:'ENOENT'});
  }
  for (const file of ['blog/index.html','projects/sage/index.html','sitemap.xml']) {
    const html = await fs.readFile(path.join(root,'dist',file),'utf8');
    assert.ok(!html.includes('/blog/sage/'), 'Sage review must not leak into production: ' + file);
  }
  assert.ok(!(await fs.readFile(path.join(root,'dist/blog/index.html'),'utf8')).includes('Review draft'), 'No review markers in production Writing');
} else if (!sageDraft.draft) {
  const html = await fs.readFile(path.join(root,'dist/blog/sage/index.html'),'utf8');
  assert.ok(!html.includes('Review draft') && !html.includes('content="noindex"'),'Published Sage is indexable');
  assert.ok(html.includes(`datetime="${sageDraft.date}"`),'Published date in article');
  assert.ok(html.includes('data-narration') && html.includes('preload="none"'),'Both approved narration voices remain lazy-loaded');
  for (const file of ['blog/index.html','projects/sage/index.html','sitemap.xml']) {
    assert.ok((await fs.readFile(path.join(root,'dist',file),'utf8')).includes('/blog/sage/'),'Published Sage linked in '+file);
  }
  assert.deepEqual(sageNarration.tracks.map(track=>track.voice).sort(),['jane','paul']);
  for (const track of sageNarration.tracks) {
    assert.match(track.src,/^\/blog\/audio\/sage-[a-f0-9]{64}\.mp3$/);
    const media = await fs.readFile(path.join(root,'dist',track.src.slice(1)));
    assert.equal(createHash('sha256').update(media).digest('hex'),track.sha256,'Published media bytes match approved '+track.voice);
    assert.ok(html.includes(track.src),'Published player includes '+track.voice);
  }
}
await assert.rejects(fs.access(path.join(root,'dist/creature-pack.js')));
await assert.rejects(fs.access(path.join(root,'dist/assets/models/creatures')));
const unsafePrebuild=spawnSync(process.execPath,[path.join(root,'tools/prepare-output.mjs')],{cwd:root,encoding:'utf8'});
assert.equal(unsafePrebuild.status,1,'static-only prebuilt deployment must fail closed');
assert.match(unsafePrebuild.stderr,/omits the FAQ function/,'the release blocker must explain the missing FAQ function');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
// The imported coral habitats and their prepared cache are retired: none of it may ship.
await assert.rejects(fs.access(path.join(root,'dist/assets/models/prepared-corals')));
for(const file of ['coral_anker_kleur.glb','coral_visnet_gezond_fish.glb'])await assert.rejects(fs.access(path.join(root,'dist/assets/models',file)));
// The page's scripts (tools/bundle-ocean.mjs): which source went into which published file.
const report=JSON.parse(await fs.readFile(path.join(root,'build-report.json'),'utf8')),scripts=new Map();
for(const name of Object.keys(report.scripts))scripts.set(name,await fs.readFile(path.join(root,'dist',name),'utf8'));
const holding=module=>{const held=Object.entries(report.scripts).filter(([,modules])=>modules.includes(module)).map(([name])=>name);assert.equal(held.length,1,`${module} should be in one published script, not ${held.length}`);return held[0];};
// Models, sounds, charts, portraits and fonts each lie in a folder named by what is in it, and the script that asks for them
// names that folder.
const folderIn=(module,kind)=>{const [found]=scripts.get(holding(module)).match(new RegExp(`assets/${kind}/v-[0-9a-f]{16}/`))||[];assert.ok(found,`${module} does not ask for a versioned folder of ${kind}`);return found;};
async function kept(folder){
  const from=path.join(root,'dist',folder),files=(await fs.readdir(from,{recursive:true,withFileTypes:true})).filter(item=>item.isFile()).map(item=>path.join(item.parentPath,item.name)).sort(),sum=createHash('sha256');
  for(const file of files){sum.update(path.relative(from,file).replaceAll('\\','/'));sum.update(await fs.readFile(file));}
  assert.equal(path.basename(folder),'v-'+sum.digest('hex').slice(0,16),`${folder} is not named by its content`);
  assert.deepEqual(await fs.readdir(path.dirname(from)),[path.basename(folder)],`${path.dirname(folder)} holds more than its versioned folder`);
  return from;
}
const opened=async file=>{const bytes=await fs.readFile(file);return openPack(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length));};
// The creatures ship in two packs, what a first dive shows and the animals that only pass by: every species the page draws
// from a model exactly once, each the same as the studio's current export of it (comparePacks), with the corals as they are.
const modelFolder=await kept(folderIn('model-pack.js','models/user-sets')),packs={};
for(const name of ['reef','visitors']){const file=path.join(modelFolder,name+'.bin');assert.deepEqual(gunzipSync(await fs.readFile(file+'.gz')),await fs.readFile(file),`${name}.bin.gz does not inflate to the pack`);packs[name]=await opened(file);}
const manifest=packs.reef.json('creature-set/manifest.json');assert.deepEqual(manifest.creatures.map(item=>item.id).sort(),SPECIES.map(item=>item.id).sort(),'the exported set must contain every runtime species exactly once');
assert.equal(manifest.faceted,true,'runtime would rebuild the packed creatures');
for(const item of manifest.creatures){
  const model=await fs.readFile(path.join(exported,'creature-set',item.file)),gltf=JSON.parse(model.subarray(20,20+model.readUInt32LE(12)).toString()),{POSITION}=gltf.meshes[0].primitives[0].attributes;
  assert.equal(gltf.accessors[POSITION].count,creatureGeometry(item.id,{lod:0}).attributes.position.count,item.id+' full mesh differs from studio');
}
assert.deepEqual(Object.keys(packs.visitors.header.models).sort(),[...VISITORS].sort(),'the passing animals and only they are in the second pack');
const compared=await comparePacks(Object.values(packs),path.join(exported,'creature-set'));await fs.rm(exported,{recursive:true,force:true});
{const folder=path.join(root,'ocean-refined/assets/models/user-sets/sets/coral-set'),{corals}=JSON.parse(await fs.readFile(path.join(folder,'manifest.json')));assert.ok(corals.length>=13);
 for(const {file} of corals)assert.deepEqual(Buffer.from(packs.reef.file('coral-set/'+file)),await fs.readFile(path.join(folder,file)),`${file} changed in the pack`);}
// The published page links one bundled stylesheet that holds every sheet of the source page, in order (one for print inside
// that medium).
const page=await fs.readFile(path.join(root,'dist/ocean.html'),'utf8'),source=await fs.readFile(path.join(root,'ocean-refined/index.html'),'utf8');
assert.equal([...page.matchAll(/<link\b[^>]*rel="stylesheet"/g)].length,1,'the page should link exactly one bundled stylesheet');
const [,sheet]=page.match(/<link rel="stylesheet" href="\.\/(site-[0-9a-f]{12}\.css)">/);
const bundle=await fs.readFile(path.join(root,'dist',sheet),'utf8'),uncomment=css=>css.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|\/\*[\s\S]*?\*\//g,(match,string)=>string||'').replace(/\s+/g,' ').trim();
assert.equal(sheet,`site-${digest(bundle).slice(0,12)}.css`,'the stylesheet is not named by its content');
let cursor=0;const flat=uncomment(bundle).replace(/(assets\/fonts\/)v-[0-9a-f]{16}\//g,'$1'),sheets=[...source.matchAll(/<link rel="stylesheet"(?: media="(\w+)")? href="\.\/([^"]+\.css)">/g)];assert.ok(sheets.length>25);
for(const [,media,href] of sheets){const text=uncomment(await fs.readFile(path.join(root,'ocean-refined',href),'utf8')),at=flat.indexOf(media?`@media ${media}{ ${text} }`:text,cursor);assert.ok(at>=cursor,`${href} missing from the bundle, out of order or outside its medium`);cursor=at;}
// Its scripts are three, in the source page's order: analytics and the health report, the world, the rest. Every script of
// the source page is in the published files, each file is there under a name made from its content, and the whole of what
// the three import is preloaded with them.
const tags=html=>[...html.matchAll(/<script type="module" src="\.\/([^"]+)"><\/script>/g)].map(match=>match[1]);
const entries=tags(page),written=tags(source);
assert.deepEqual(entries.map(name=>name.replace(/-[A-Z2-7]{8}\.js$/,'')),['first','world','panels'],'the page should run three bundled scripts');
assert.equal([...page.matchAll(/<script\b[^>]*\ssrc=/g)].length,3,'a script on the page is not one of the bundles');
const reached=new Set(),imports=text=>[...text.matchAll(/(?:\bfrom|\bimport)"\.\/([^"]+)"/g)].map(match=>match[1]);
const follow=name=>{if(reached.has(name))return;reached.add(name);for(const next of imports(scripts.get(name)))if(next!=='services-config.js')follow(next);};
const runs=entries.map(name=>{const before=new Set(reached);follow(name);return [...reached].filter(item=>!before.has(item));});
for(const name of written)holding(name);
for(const [index,names] of [['health-report.js'],['world.js'],written.slice(3)].entries())for(const name of names)assert.ok(runs[index].includes(holding(name))||runs.slice(0,index).flat().includes(holding(name)),`${name} does not run with the ${entries[index]} script`);
// (One that others import runs with the first of them, on the source page too.)
{const alone=[];for(const name of written.slice(3))if(!/^export\b/m.test(await fs.readFile(path.join(root,'ocean-refined',name),'utf8')))alone.push(name);
 assert.ok(alone.length>10);assert.deepEqual(report.scripts[entries[2]].filter(name=>alone.includes(name)),alone,'the page\'s scripts run out of order');}
const preloaded=new Set([...page.matchAll(/rel="modulepreload"[^>]* href="\.\/([^"]+)"/g)].map(m=>m[1]));
for(const name of reached)assert.ok(entries.includes(name)||preloaded.has(name),`${name} is not preloaded`);
for(const name of preloaded)await fs.access(path.join(root,'dist',name));
for(const module of ['reef.js','frame-pacing.js','living-world.js','vendor/three.core.min.js'])assert.ok(reached.has(holding(module)),`${module} is not loaded with the page`);
// The names an error report shows stay as written.
for(const name of ['reefSteps','bakeCell','createDiver'])assert.ok([...scripts.values()].some(text=>new RegExp(`function[ *]${name}\\(`).test(text)),`${name} lost its name`);
// Pages outside the ocean load analytics by its plain name: the module the ocean itself runs.
assert.ok(imports(await fs.readFile(path.join(root,'dist/analytics.js'),'utf8')).includes(holding('analytics.js'))&&reached.has(holding('analytics.js')));
// Nothing the studio, the tests or the exporters use is published.
{const shipped=new Set(Object.values(report.scripts).flat());for(const name of ['creature-studio.js','world-viewer.js','ui-gallery.js','asset-review.js','creature-export.js','vendor/GLTFExporter.js'])assert.ok(!shipped.has(name),`${name} should not ship`);}
// What a browser keeps for good is named by its content, everything else is asked about again, and no path is matched by two
// rules (the host would let the later one win).
{const rules=JSON.parse(await fs.readFile(path.join(root,'vercel.json'),'utf8')).headers.map(rule=>({match:new RegExp(`^${rule.source}$`),cache:rule.headers.find(item=>item.key==='Cache-Control')?.value})).filter(rule=>rule.cache);
 const files=(await fs.readdir(path.join(root,'dist'),{recursive:true,withFileTypes:true})).filter(item=>item.isFile()).map(item=>'/'+path.relative(path.join(root,'dist'),path.join(item.parentPath,item.name)).replaceAll('\\','/'));
 for(const file of files){const matched=rules.filter(rule=>rule.match.test(file)),named=/^\/(?:site-[0-9a-f]{12}\.css|[a-z0-9-]+-[A-Z2-7]{8}\.js|assets\/.*\/v-[0-9a-f]{16}\/.*|blog\/audio\/[a-z0-9-]+-[a-f0-9]{64}\.mp3)$/.test(file);
  assert.ok(matched.length<2,`${file} is matched by ${matched.length} cache rules`);
  assert.equal(matched[0]?.cache.includes('immutable')??false,named,`${file} is ${named?'not ':''}cached for good`);}
 for(const file of ['/ocean.html','/index.html','/analytics.js','/services-config.js','/vendor/posthog.js'])assert.equal(rules.find(rule=>rule.match.test(file)).cache,'public, max-age=0, must-revalidate',file);}
assert.ok(!(await fs.readdir(path.join(root,'dist'),{recursive:true})).some(name=>name.endsWith('.glb')),'a loose model ships beside the packs');
await kept(folderIn('field-guide.js','prepared/portraits'));
{const [font]=page.match(/assets\/fonts\/v-[0-9a-f]{16}\/[\w-]+\.woff2/);await kept(path.dirname(font));await fs.access(path.join(root,'dist',font));assert.ok(bundle.includes(`./${font}`),'the page preloads a font its stylesheet does not use');}
const chartFolder=await kept(folderIn('prepared-charts.js','prepared/charts'));
const prepared=JSON.parse(await fs.readFile(path.join(chartFolder,'manifest.json'),'utf8'));
for(const {file,width,height} of Object.values(prepared.charts)){
  const bytes=await fs.readFile(path.join(chartFolder,file));
  assert.equal((file.endsWith('.gz')?gunzipSync(bytes):bytes).length,width*height*4,'prepared chart lost pixel data');
}
{const clips=path.join(root,'ocean-refined/assets/audio/clips'),pack=await opened(path.join(await kept(folderIn('ambient-audio.js','audio')),'clips.bin')),names=await fs.readdir(clips);assert.deepEqual(Object.keys(pack.header.files).sort(),[...names].sort());
 for(const name of ['breath0.mp3','sea.mp3','whale0.mp3','clicks0.mp3','thunder0.mp3'])assert.ok(names.includes(name),`sound clip ${name} missing`);for(const name of names)assert.deepEqual(Buffer.from(pack.file(name)),await fs.readFile(path.join(clips,name)),`${name} changed in the pack`);}
console.log(`Build checks passed: stale files removed, retired assets excluded, ${compared.species} creatures in two packs (no corner more than ${(compared.worst*1000).toFixed(2)} mm from its model, skins and corals exact), imported corals retired, one bundled stylesheet, ${scripts.size} bundled scripts preloaded, named by their content and cached for good, sound clips without their sources`);

const {PORTFOLIO_CONTENT}=await import('../ocean-refined/portfolio-content.js');
console.log('Static portfolio integrity:',await checkPortfolioPages({out:path.join(root,'dist'),content:PORTFOLIO_CONTENT,siteURL:SITE_URL}));
