import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {contentRevision, durationLabel, loadNarration, mediaName, narrationText, NARRATION_VERSION, renderNarration, sha256, spokenText, validateManifest} from './blog-narration.mjs';

const post = {title:'Rim Rush', blocks:[{p:'A 2D game with NBA 2K controls.', links:[{label:'NBA', url:'https://example.com'}]}, {h2:'Play with friends'}, {quote:'A memory'}, {link:{label:'Try the game', url:'https://example.com'}}, {images:[{caption:'Do not narrate'}]}]};
const slug = 'rim-rush';
const voice = 'am_michael';
const revision = contentRevision(post, voice);
const filename = mediaName(slug, revision);
const bytes = Buffer.alloc(1050, 2);
const manifest = {schema:1, engine:NARRATION_VERSION, voice, lang:'en-US', revision,
  src:'/blog/audio/' + filename, duration:123.4, sha256:sha256(bytes)};

test('Narrates actual title, body and headings, not links or image captions', () => {
  assert.deepEqual(narrationText(post), ['Rim Rush', 'A 2D game with NBA 2K controls.', 'Play with friends', 'A memory']);
  assert.equal(spokenText(post)[1], 'A 2 D game with N B A two K controls.');
  assert.equal(contentRevision({...post, blocks: [...post.blocks, {link:{label:'Different CTA',url:'https://example.com'}}]}, voice), revision);
  assert.notEqual(contentRevision({...post,title:'New title'}, voice), revision);
  assert.notEqual(contentRevision({...post, blocks:[...post.blocks,{p:'New sentence'}]}, voice), revision);
  assert.notEqual(contentRevision(post, 'af_heart'), revision);
});

test('Rejects malformed, stale, untrusted and traversal manifests', () => {
  assert.equal(validateManifest(manifest, slug, post).local, true);
  for (const invalid of [
    null, {}, {...manifest, duration:NaN}, {...manifest, duration:0}, {...manifest, duration:7201},
    {...manifest, revision:'0'.repeat(64)}, {...manifest, voice:'arbitrary'}, {...manifest, lang:'en-GB'},
    {...manifest, engine:'old'}, {...manifest, sha256:'invalid'}, {...manifest, src:'javascript:alert(1)'},
    {...manifest, src:'/blog/audio/../' + filename},
    {...manifest, src:'https://evil.com/' + filename},
    {...manifest, src:'https://my.public.blob.vercel-storage.com.evil.com/blog/audio/' + filename},
    {...manifest, src:'https://my.public.blob.vercel-storage.com/blog/audio/' + filename + '?tracking=1'},
    {...manifest, src:'https://person@my.public.blob.vercel-storage.com/blog/audio/' + filename}
  ]) assert.equal(validateManifest(invalid, slug, post), null);
  const remote = {...manifest, src:'https://test-123.public.blob.vercel-storage.com/blog/audio/' + filename};
  assert.equal(validateManifest(remote, slug, post).local, false);
  assert.throws(() => mediaName('../private', revision));
  assert.equal(validateManifest(manifest, slug, {...post,title:'Updated post'}), null);
});

test('No narration shown on missing file, malformed JSON, stale text, or media checksum mismatch', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'test-narration-'));
  const folder = pathToFileURL(temp + '/');
  const dir = join(temp, 'audio');
  const metadata = join(dir, slug + '.json');
  const options = {folder, slug, post, warn:()=>{}};
  try {
    await mkdir(dir);
    assert.equal(await loadNarration(options), null);
    await writeFile(metadata, '{');
    assert.equal(await loadNarration(options), null);
    await writeFile(metadata, JSON.stringify(manifest));
    assert.equal(await loadNarration(options), null);
    await writeFile(join(dir,filename), Buffer.alloc(1050));
    assert.equal(await loadNarration(options), null);
    await writeFile(join(dir,filename), bytes);
    assert.equal((await loadNarration(options)).filename, filename);
    assert.equal(await loadNarration({...options,post:{...post,title:'updated'} }), null);
  } finally { await rm(temp,{recursive:true,force:true}); }
});

test('Player is hidden before progressive enhancement, and audio has no source attributes', () => {
  const html = renderNarration(manifest, s=>s);
  assert.match(html, /data-narration[^>]+hidden>/);
  assert.match(html, /<audio preload="none" data-narration-media[^>]+hidden><\/audio>/);
  assert.doesNotMatch(html, /<audio[^>]+(?:autoplay|src=)|<source\b/);
  assert.match(html, /AI narration · 2:03/);
  assert.match(html, /role="status"/);
  assert.equal(durationLabel(61.9), '1:01');
  assert.equal(renderNarration(null, s=>s), '');
});
