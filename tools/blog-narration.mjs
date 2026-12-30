import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';

// Kyutai's official English no-cloning model, pinned weights/voice release.
export const NARRATION_VERSION = 'pocket-tts-v4.0.1-rust3.3.0/english_2026-10-a7056f50/mono-mp3-48k/script-v1';
const ENGINES = new Set([NARRATION_VERSION]);
// Only authorized, commercially permitted and attributed stock presets.
export const VOICES = Object.freeze({paul: 'en', jane: 'en'});
export const DEFAULT_VOICE = 'paul';
const VOICE_LABELS = Object.freeze({paul: {short:'M', full:'Male'}, jane: {short:'F', full:'Female'}});
export function voiceLabel(voice) {
  return VOICE_LABELS[voice]?.short ?? '';
}
const speedOptions = [
  {value:'0.75', short:'0.75×', full:'0.75×'},
  {value:'1', short:'1×', full:'1×'},
  {value:'1.25', short:'1.25×', full:'1.25×'},
  {value:'1.5', short:'1.5×', full:'1.5×'},
  {value:'2', short:'2×', full:'2×'},
];
function renderMenu(kind, title, options, value, esc) {
  const selected = options.find(option => option.value === value) ?? options[0];
  const id = 'article-narration-' + kind;
  const menu = options.map(option => `<div role="option" tabindex="-1" class="narration-option" data-value="${esc(option.value)}" aria-label="${esc(option.full)}" aria-selected="${option === selected}"${option.src ? ' data-src="' + esc(option.src) + '" data-duration="' + option.duration + '"' : ''}><span>${esc(option.short)}</span><svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 8l3 3 7-7"/></svg></div>`).join('');
  return `<div class="narration-${kind} narration-menu" id="${id}" data-narration-reveal data-narration-${kind} data-value="${esc(selected.value)}" inert>
    <button type="button" class="narration-menu-trigger" aria-label="${title}: ${esc(selected.full)}" aria-haspopup="listbox" aria-expanded="false" aria-controls="${id}-list" data-menu-trigger data-menu-name="${title}"><span data-menu-value>${esc(selected.short)}</span><svg class="narration-chevron" aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m4 6 4 4 4-4"/></svg></button>
    <div role="listbox" aria-label="${title}" class="narration-menu-options" id="${id}-list" hidden>${menu}</div>
  </div>`;
}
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
    const pronounced = line.replace(/[“”"]/gu, '')
      // Spell initials in the approved spoken script; quotes are punctuation, not words.
      .replace(/\bChatGPT\b/g, 'Chat G P T')
      .replace(/\bACL\b/g, 'A C L')
      .replace(/\bXYZ\b/g, 'X Y Z')
      .replace(/\bVibeathon\b/g, 'Vibe-a-thon')
      .replace(/\bTodoist\b/g, 'To-do-ist')
      .replace(/\bpre-fill\b/g, 'pre fill')
      .replace(/\bemotes\b/g, 'ee-motes')
      .replace(/\bNBA\b/g, 'N B A')
      .replace(/\bAI\b/g, 'A I')
      .replace(/\b([23])D\b/g, '$1 D')
      .replace(/\b2v2\b/gi, 'two versus two')
      .replace(/\b2K\b/g, 'two K')
      .replace(/\bGPT\b/g, 'G P T');
    // Title and standalone headings get a spoken pause even without punctuation.
    return /[.!?…]$/.test(pronounced) || index > 0 && /["”']$/.test(pronounced) ? pronounced : pronounced + '.';
  });
}

export function contentRevision(post, voice, engine = NARRATION_VERSION) {
  if (!Object.hasOwn(VOICES, voice) || !ENGINES.has(engine)) throw Error('Unknown Pocket TTS voice or engine');
  return sha256(JSON.stringify([engine, voice, narrationText(post), spokenText(post)]));
}

export function mediaName(slug, revision) {
  if (!slugPattern.test(slug) || !shaPattern.test(revision)) throw Error('Invalid narration filename');
  return slug + '-' + revision + '.mp3';
}

export function validateManifest(manifest, slug, post) {
  if (!manifest || typeof manifest !== 'object' || manifest.schema !== 1 || !ENGINES.has(manifest.engine) ||
      typeof manifest.voice !== 'string' || !Object.hasOwn(VOICES, manifest.voice) ||
      manifest.lang !== VOICES[manifest.voice] || !shaPattern.test(manifest.sha256 ?? '') ||
      !Number.isFinite(manifest.duration) || manifest.duration < 1 || manifest.duration > 7200 ||
      manifest.revision !== contentRevision(post, manifest.voice, manifest.engine) || typeof manifest.src !== 'string') return null;
  const filename = mediaName(slug, manifest.revision);
  const local = manifest.src === '/blog/audio/' + filename;
  // Only a separately provisioned, public Vercel Blob store may serve remote narration.
  // No arbitrary hosts, credentials, query strings or mutable filenames.
  if (!local && !new RegExp('^https://[a-z0-9-]+\\.public\\.blob\\.vercel-storage\\.com/blog/audio/' + filename.replace('.', '\\.') + '$').test(manifest.src)) return null;
  return {...manifest, filename, local};
}

// Schema 1 is the original single track; schema 2 stores independent voices
// for the same article. Invalid and stale voices never appear in the selector.
export async function loadNarration({post, slug, folder, warn = console.warn}) {
  try {
    const manifest = JSON.parse(await readFile(new URL('audio/' + slug + '.json', folder), 'utf8'));
    const candidates = manifest.schema === 1 ? [manifest] : manifest.schema === 2 && Array.isArray(manifest.tracks) ? manifest.tracks : [];
    if (!candidates.length || candidates.length > 64) throw Error('Invalid narration catalog');
    const tracks = [];
    for (const entry of candidates) {
      try {
        const validated = validateManifest(entry, slug, post);
        if (!validated) throw Error('Invalid or stale narration manifest');
        if (tracks.some(track => track.voice === validated.voice)) throw Error('Duplicate narration voice');
        if (validated.local) {
          const bytes = await readFile(new URL('audio/' + validated.filename, folder));
          if (bytes.length < 1000 || sha256(bytes) !== validated.sha256) throw Error('Missing or corrupt local narration');
        }
        tracks.push(validated);
      } catch (error) {
        warn('Narration voice omitted for ' + slug + ': ' + error.message);
      }
    }
    if (!tracks.length) return null;
    const wanted = manifest.schema === 1 ? manifest.voice : manifest.defaultVoice;
    const defaultVoice = tracks.some(track => track.voice === wanted) ? wanted :
      tracks.some(track => track.voice === DEFAULT_VOICE) ? DEFAULT_VOICE : tracks[0].voice;
    return {tracks, defaultVoice};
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
  const tracks = narration.tracks ?? [narration];
  const selected = tracks.find(track => track.voice === narration.defaultVoice) ?? tracks[0];
  const options = tracks.slice().sort((a,b) => voiceLabel(a.voice).localeCompare(voiceLabel(b.voice))).map(track => ({
    value: track.voice, ...VOICE_LABELS[track.voice], src: track.src, duration: track.duration,
  }));
  return `<section class="journal-narration" role="group" aria-label="Listen to this article" data-narration data-expanded="false" hidden>
  <div class="narration-top">
    <button type="button" class="narration-play" data-narration-play aria-label="Listen to this article" aria-expanded="false" aria-controls="article-narration-voice article-narration-speed article-narration-progress"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="currentColor"><path data-narration-icon d="M7 4L20 12L7 20Z"/></svg><span data-narration-label>Listen to this article</span></button>
    ${renderMenu('voice', 'Narration voice', options, selected.voice, esc)}
    ${renderMenu('speed', 'Playback speed', speedOptions, '1', esc)}
  </div>
  <div class="narration-controls" id="article-narration-progress" data-narration-controls data-narration-reveal inert><div class="narration-controls-inner">
    <label class="narration-seek"><span class="narration-sr-only">Seek in article narration</span><input type="range" data-narration-seek min="0" max="${selected.duration}" value="0" step="0.1" aria-valuetext="0:00 of ${durationLabel(selected.duration)}" disabled></label>
    <div class="narration-times"><span data-narration-time>0:00</span><span data-narration-duration>${durationLabel(selected.duration)}</span></div>
  </div></div>
  <span data-narration-status class="narration-status" role="status"></span><audio preload="none" data-narration-media aria-label="AI-generated stock voice narration of this article" hidden></audio>
</section>`;
}
