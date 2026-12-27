import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';

export const NARRATION_VERSION = 'kokoro-v1.0-int8/onnx-0.4.9/mono-mp3-64k/script-v1';
export const VOICES = Object.freeze({af_heart: 'en-US', am_michael: 'en-US', bf_emma: 'en-GB'});
export const DEFAULT_VOICE = 'am_michael';
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const shaPattern = /^[a-f0-9]{64}$/;
export const sha256 = value => createHash('sha256').update(value).digest('hex');
const clean = value => value.normalize('NFC').replace(/\s+/gu, ' ').trim();

// Never generate from captions, links, image metadata, or a rewritten summary.
export function narrationText(post) {
  if (typeof post?.title !== 'string' || !Array.isArray(post.blocks)) throw Error('Invalid narration article');
  const text = [post.title];
  for (const block of post.blocks) {
    for (const key of ['p', 'h2', 'quote']) {
      if (typeof block[key] === 'string') text.push(block[key]);
    }
  }
  return text.map(clean).filter(Boolean);
}

export function spokenText(post) {
  return narrationText(post).map((line, index) => {
    const pronounced = line.replace(/\bNBA\b/g, 'N B A')
      .replace(/\bAI\b/g, 'A I')
      .replace(/\b([23])D\b/g, '$1 D')
      .replace(/\b2v2\b/gi, 'two versus two')
      .replace(/\b2K\b/g, 'two K')
      .replace(/\bGPT\b/g, 'G P T');
    // Title and standalone headings get a spoken pause even without punctuation.
    return /[.!?…]$/.test(pronounced) || index > 0 && /["”']$/.test(pronounced) ? pronounced : pronounced + '.';
  });
}

export function contentRevision(post, voice) {
  if (!Object.hasOwn(VOICES, voice)) throw Error('Unknown Kokoro voice');
  return sha256(JSON.stringify([NARRATION_VERSION, voice, narrationText(post), spokenText(post)]));
}

export function mediaName(slug, revision) {
  if (!slugPattern.test(slug) || !shaPattern.test(revision)) throw Error('Invalid narration filename');
  return slug + '-' + revision + '.mp3';
}

export function validateManifest(manifest, slug, post) {
  if (!manifest || typeof manifest !== 'object' || manifest.schema !== 1 || manifest.engine !== NARRATION_VERSION ||
      typeof manifest.voice !== 'string' || !Object.hasOwn(VOICES, manifest.voice) ||
      manifest.lang !== VOICES[manifest.voice] || !shaPattern.test(manifest.sha256 ?? '') ||
      !Number.isFinite(manifest.duration) || manifest.duration < 1 || manifest.duration > 7200 ||
      manifest.revision !== contentRevision(post, manifest.voice) || typeof manifest.src !== 'string') return null;
  const filename = mediaName(slug, manifest.revision);
  const local = manifest.src === '/blog/audio/' + filename;
  // Only a separately provisioned, public Vercel Blob store may serve remote narration.
  // No arbitrary hosts, credentials, query strings or mutable filenames.
  if (!local && !new RegExp('^https://[a-z0-9-]+\\.public\\.blob\\.vercel-storage\\.com/blog/audio/' + filename.replace('.', '\\.') + '$').test(manifest.src)) return null;
  return {...manifest, filename, local};
}

export async function loadNarration({post, slug, folder, warn = console.warn}) {
  try {
    const manifest = JSON.parse(await readFile(new URL('audio/' + slug + '.json', folder), 'utf8'));
    const validated = validateManifest(manifest, slug, post);
    if (!validated) throw Error('Invalid or stale narration manifest');
    if (validated.local) {
      const bytes = await readFile(new URL('audio/' + validated.filename, folder));
      if (bytes.length < 1000 || sha256(bytes) !== validated.sha256) throw Error('Missing or corrupt local narration');
    }
    return validated;
  } catch (error) {
    if (error.code !== 'ENOENT') warn('Narration omitted for ' + slug + ': ' + error.message);
    return null;
  }
}

export function durationLabel(seconds) {
  const value = Math.floor(seconds);
  return Math.floor(value / 60) + ':' + String(value % 60).padStart(2, '0');
}

export function renderNarration(narration, esc) {
  if (!narration) return '';
  return `<div class="journal-narration" data-narration data-audio-src="${esc(narration.src)}" data-duration="${narration.duration}" hidden>
  <div class="narration-intro"><button type="button" class="narration-play" data-narration-play><span aria-hidden="true" data-narration-icon>▶</span> <span data-narration-label>Listen to this article</span></button><span class="narration-details">AI narration · ${durationLabel(narration.duration)}</span></div>
  <div class="narration-controls" data-narration-controls hidden>
    <label class="narration-seek"> <span class="narration-sr-only">Seek in article narration</span><input type="range" data-narration-seek min="0" max="${narration.duration}" value="0" step="0.1" disabled></label>
    <div class="narration-times"><span data-narration-time>0:00 / ${durationLabel(narration.duration)}</span><label>Speed <select aria-label="Playback speed" data-narration-speed><option value="0.75">0.75×</option><option selected value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label></div>
  </div>
  <span data-narration-status class="narration-status" role="status"></span><audio preload="none" data-narration-media aria-label="AI narration of this article" hidden></audio>
</div>`;
}
