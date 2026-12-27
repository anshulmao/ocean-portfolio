// Authoring tool only. Normal portfolio builds never load or run the renderer.
import {execFileSync} from 'node:child_process';
import {readFile, writeFile, rename, mkdtemp, rm, mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {contentRevision, DEFAULT_VOICE, loadNarration, mediaName, NARRATION_VERSION, sha256, spokenText, VOICES} from './blog-narration.mjs';
import {renderPocketNarration} from './render-pocket-narration.mjs';

const [slug, voice = DEFAULT_VOICE] = process.argv.slice(2);
if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug ?? '') || !Object.hasOwn(VOICES, voice) || !process.env.POCKET_TTS_DIR) {
  throw Error('Usage: POCKET_TTS_DIR=/path/to/pinned-pocket-assets node tools/generate-blog-narration.mjs <slug> [alba|jane]');
}
const folder = new URL('../writing/', import.meta.url);
const post = JSON.parse(await readFile(new URL(slug + '.json', folder), 'utf8'));
const revision = contentRevision(post, voice);
const existing = await loadNarration({post, slug, folder});
if (existing?.tracks.some(track => track.revision === revision)) {
  console.log('Current narration already exists. Nothing rendered.');
  process.exit(0);
}
const filename = mediaName(slug, revision);
const cache = await mkdtemp(join(tmpdir(), 'blog-narration-'));
try {
  const output = join(cache, filename);
  await renderPocketNarration({assets: process.env.POCKET_TTS_DIR, voice, paragraphs: spokenText(post), workDir: cache, output});
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_name,channels', '-of', 'json', output], {encoding: 'utf8'}));
  const duration = Number(Number(probe.format?.duration).toFixed(3));
  if (!(duration >= 1 && duration <= 7200) || probe.streams?.length !== 1 ||
      probe.streams[0].codec_name !== 'mp3' || probe.streams[0].channels !== 1) throw Error('Unexpected encoded narration');
  const bytes = await readFile(output);
  if (bytes.length < 1000) throw Error('Encoded file is empty');
  const manifest = {schema: 1, engine: NARRATION_VERSION, voice, lang: VOICES[voice], revision,
    src: '/blog/audio/' + filename, duration, sha256: sha256(bytes)};
  const entries = (existing?.tracks ?? []).filter(track => track.voice !== voice).map(({filename: _filename, local: _local, ...track}) => track);
  entries.push(manifest);
  const catalog = {schema: 2, defaultVoice: entries.some(track=>track.voice===DEFAULT_VOICE) ? DEFAULT_VOICE : existing?.defaultVoice ?? voice, tracks: entries};
  const target = new URL('audio/', folder);
  await mkdir(target, {recursive: true});
  await writeFile(new URL(filename, target), bytes);
  // Publish metadata last, only after complete verified media exists.
  const temporary = new URL(slug + '.json.tmp', target);
  await writeFile(temporary, JSON.stringify(catalog, null, 2) + '\n');
  await rename(temporary, new URL(slug + '.json', target));
  console.log(JSON.stringify(catalog, null, 2));
} finally {
  await rm(cache, {recursive: true, force: true});
}
