import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {checkPortfolioPages} from './check-portfolio-pages.mjs';
import {SITE_URL} from './site-identity.mjs';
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
// The imported coral habitats and their prepared cache are retired: none of it may ship.
await assert.rejects(fs.access(path.join(root,'dist/assets/models/prepared-corals')));
for(const file of ['coral_anker_kleur.glb','coral_visnet_gezond_fish.glb'])await assert.rejects(fs.access(path.join(root,'dist/assets/models',file)));
// The page's scripts (tools/bundle-ocean.mjs): which source went into which published file.
const report=JSON.parse(await fs.readFile(path.join(root,'build-report.json'),'utf8')),scripts=new Map();
for(const name of Object.keys(report.scripts))scripts.set(name,await fs.readFile(path.join(root,'dist',name),'utf8'));
const holding=module=>{const held=Object.entries(report.scripts).filter(([,modules])=>modules.includes(module)).map(([name])=>name);assert.equal(held.length,1,`${module} should be in one published script, not ${held.length}`);return held[0];};
const code=scripts.get(holding('user-creatures.js')),version=code.match(/user-sets\/(v-[a-f0-9]{16})\/sets/)[1];
for(const [name,text] of scripts)assert.ok(!text.includes('user-sets/sets/'),`${name} asks for models without a version`);
const packs=path.join(root,'dist/assets/models/user-sets',version,'sets/creature-set');const manifest=JSON.parse(await fs.readFile(path.join(packs,'manifest.json')));assert.deepEqual(manifest.creatures.map(item=>item.id).sort(),SPECIES.map(item=>item.id).sort(),'the exported pack must contain every runtime species exactly once');for(const item of manifest.creatures){await fs.access(path.join(packs,item.file));assert.deepEqual(gunzipSync(await fs.readFile(path.join(packs,item.file+'.gz'))),await fs.readFile(path.join(packs,item.file)),`${item.file}.gz does not inflate to the model`);}assert.match(scripts.get(holding('assets.js')),/GZIPPED=!0/,'assets.js does not read the gzipped models');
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
// The schooling fish take their skins from the same files (school-fish.js): the same versioned folder.
assert.ok(scripts.get(holding('school-fish.js')).includes(`assets/models/user-sets/${version}/sets/creature-set/`),'school-fish.js does not point at the versioned creature set');
// The published page links one bundled stylesheet that holds every sheet of the source page, in order (one for print inside
// that medium).
const page=await fs.readFile(path.join(root,'dist/ocean.html'),'utf8'),source=await fs.readFile(path.join(root,'ocean-refined/index.html'),'utf8');
assert.equal([...page.matchAll(/<link\b[^>]*rel="stylesheet"/g)].length,1,'the page should link exactly one bundled stylesheet');
const [,sheet]=page.match(/<link rel="stylesheet" href="\.\/(site-[0-9a-f]{12}\.css)">/);
const bundle=await fs.readFile(path.join(root,'dist',sheet),'utf8'),uncomment=css=>css.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|\/\*[\s\S]*?\*\//g,(match,string)=>string||'').replace(/\s+/g,' ').trim();
assert.equal(sheet,`site-${digest(bundle).slice(0,12)}.css`,'the stylesheet is not named by its content');
let cursor=0;const flat=uncomment(bundle),sheets=[...source.matchAll(/<link rel="stylesheet"(?: media="(\w+)")? href="\.\/([^"]+\.css)">/g)];assert.ok(sheets.length>25);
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
 for(const file of files){const matched=rules.filter(rule=>rule.match.test(file)),named=/^\/(?:site-[0-9a-f]{12}\.css|[a-z0-9-]+-[A-Z2-7]{8}\.js|assets\/models\/user-sets\/v-[0-9a-f]{16}\/.*)$/.test(file);
  assert.ok(matched.length<2,`${file} is matched by ${matched.length} cache rules`);
  assert.equal(matched[0]?.cache.includes('immutable')??false,named,`${file} is ${named?'not ':''}cached for good`);}
 for(const file of ['/ocean.html','/index.html','/analytics.js','/services-config.js','/vendor/posthog.js'])assert.equal(rules.find(rule=>rule.match.test(file)).cache,'public, max-age=0, must-revalidate',file);}
const chartFolder=path.join(root,'dist/assets/prepared/charts');
const prepared=JSON.parse(await fs.readFile(path.join(chartFolder,'manifest.json'),'utf8'));
for(const {file,width,height} of Object.values(prepared.charts)){
  const bytes=await fs.readFile(path.join(chartFolder,file));
  assert.equal((file.endsWith('.gz')?gunzipSync(bytes):bytes).length,width*height*4,'prepared chart lost pixel data');
}
{const clips=await fs.readdir(path.join(root,'dist/assets/audio/clips'));for(const name of ['breath0.mp3','sea.mp3','whale0.mp3','clicks0.mp3','thunder0.mp3'])assert.ok(clips.includes(name),`sound clip ${name} missing`);await assert.rejects(fs.access(path.join(root,'dist/assets/audio/source')),'sound sources must not ship');}
console.log(`Build checks passed: stale files removed, retired assets excluded, ${manifest.creatures.length} models (gzipped copies exact), imported corals retired, one bundled stylesheet, ${scripts.size} bundled scripts preloaded, named by their content and cached for good, sound clips without their sources`);

await assert.rejects(fs.access(path.join(root,'dist/assets/models/user-sets/sets')));
const {PORTFOLIO_CONTENT}=await import('../ocean-refined/portfolio-content.js');
console.log('Static portfolio integrity:',await checkPortfolioPages({out:path.join(root,'dist'),content:PORTFOLIO_CONTENT,siteURL:SITE_URL}));
