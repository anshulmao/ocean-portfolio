import { DISPLAY_MAX_DEPTH } from './depth-metrics.js';
import { SPECIES } from './field-guide.js';

// One bar per eighth of the swim. Long sessions and quick dips cost the same:
// 32 notes at 120 bpm, a 16-second mono keepsake, no recordings or uploads.
const BEATS = 32, STEP = .5, SECONDS = BEATS * STEP, RATE = 22050;
const SCALE = [74, 71, 69, 66, 64, 62, 59, 57, 54, 52, 50]; // D major pentatonic, high to low
// Wildlife answers in a different register for each field-guide habitat.
const CHIMES = { open: [81, 76], reef: [76, 81], floor: [71, 66], site: [69, 74, 78], find: [78, 81, 86] };

export function composeDive(record, depthAt, sites) {
  const beats = Array.from({ length: BEATS }, () => []);
  function mark(t, kind, name) {
    const beat = Math.round(t / record.time * (BEATS - 1));
    beats[Math.max(0, Math.min(BEATS - 1, beat))].push({ kind, name, time: Math.min(t, record.time) });
  }
  // A find takes precedence over a site, then wildlife. Several sightings on
  // the same beat make one chime, not a pile of simultaneous voices.
  for (const item of record.keepsakes || []) mark(item.t, 'find', item.name);
  for (const [id, visit] of Object.entries(record.sites)) mark(visit.t, 'site', sites[id].name);
  for (const [id, visit] of Object.entries(record.seen)) {
    const species = SPECIES.find(item => item.id === id);
    if (species) mark(visit.t, species.habitat, species.name);
  }
  return beats.map((marks, i) => {
    // Keep a marked beat on the actual event, even on a very long dive.
    const time = marks[0]?.time ?? record.time * i / (BEATS - 1);
    const depth = depthAt(time);
    const step = Math.round(Math.min(1, Math.max(0, depth / DISPLAY_MAX_DEPTH)) * (SCALE.length - 1));
    return { time, depth, pitch: SCALE[step], marks };
  });
}

// A small wavetable for a soft glass mallet, its darker bass and a bright
// answering bell. Render only on Play or Save. The download and the player
// use the same bytes, even in browsers with no Web Audio support.
export function renderSong(notes) {
  const samples = new Float32Array(RATE * SECONDS);
  const wave = Float32Array.from({ length: 4096 }, (_, i) => Math.sin(i * 2 * Math.PI / 4096));
  function strike(start, pitch, volume, decay, attack = .012) {
    const at = Math.round(start * RATE), step = 4096 * 440 * 2 ** ((pitch - 69) / 12) / RATE;
    const size = Math.round(decay * RATE), rise = attack * RATE;
    for (let i = 0; i < size && at + i < samples.length; i++) {
      const fade = 1 - i / size, phase = step * i;
      const tone = wave[phase & 4095] + .27 * fade * wave[(phase * 2.003) & 4095];
      samples[at + i] += volume * Math.min(1, i / rise) * fade * fade * fade * tone;
    }
  }
  notes.forEach(({ pitch, marks }, i) => {
    const at = i * STEP;
    if (!(i % 4)) {
      const bass = [38, 35, 31, 33, 38, 35, 33, 38][i / 4];
      strike(at, bass, .16, 3.5, .18);
      strike(at + .07, bass + 7, .07, 3.1, .26);
    }
    strike(at, pitch, i % 2 ? .11 : .18, 1.7);
    strike(at + .32, pitch, .036, 1);
    if (marks.length) {
      CHIMES[marks[0].kind].forEach((bell, j) => strike(at + .094 * j, bell, .105, 1.35));
    }
  });
  // Uncompressed little-endian 16-bit mono. A short final fade covers even a
  // chime from a sighting on the last beat.
  const wav = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const tag = (at, text) => [...text].forEach((c, i) => wav.setUint8(at + i, c.charCodeAt(0)));
  const word = (at, n) => wav.setUint16(at, n, true);
  const size = (at, n) => wav.setUint32(at, n, true);
  tag(0, 'RIFF'); size(4, wav.byteLength - 8); tag(8, 'WAVEfmt '); size(16, 16);
  word(20, 1); word(22, 1); size(24, RATE); size(28, RATE * 2); word(32, 2); word(34, 16);
  tag(36, 'data'); size(40, samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    const fade = Math.min(1, (samples.length - i - 1) / (RATE * .22));
    wav.setInt16(44 + i * 2, Math.round(samples[i] * 28000 * fade), true);
  }
  return wav.buffer;
}

export function mountDiveSong(dialog, { sites, clock, depthAt }) {
  const profile = dialog.querySelector('.ds-profile'), player = document.createElement('div');
  player.className = 'dive-song';
  player.setAttribute('role', 'group');
  player.setAttribute('aria-label', 'Dive song');
  player.innerHTML = `
    <button type="button" class="song-play" aria-label="Play dive song">
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 3L17 10L5 17Z"/></svg>
      <span>Dive song</span>
    </button>
    <div class="song-score">
      <div class="song-bars" aria-hidden="true"></div>
      <input type="range" min="0" max="${BEATS - 1}" step="1" value="0" aria-label="Scrub through your dive">
    </div>
    <button type="button" class="song-save" aria-label="Save dive song as WAV" title="Save dive song as WAV">
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2v11m-4-4 4 4 4-4M3 14v3h14v-3"/></svg>
    </button>
    <div class="song-caption"><span></span><time></time></div>`;
  profile.querySelector('figcaption').append(player);

  const play = player.querySelector('.song-play'), save = player.querySelector('.song-save');
  const bars = player.querySelector('.song-bars'), seek = player.querySelector('input');
  const caption = player.querySelector('.song-caption span'), duration = player.querySelector('time');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let notes, cursor, number, url, audio, timer, silentStart, beat, ended, offset;

  function file() {
    return url ||= URL.createObjectURL(new Blob([renderSong(notes)], { type: 'audio/wav' }));
  }
  function show(i, advancing = false) {
    beat = i;
    const note = notes[i], names = note.marks.map(mark => mark.name);
    const position = `${clock(note.time)} · ${note.depth.toFixed(1)} m`;
    seek.value = i;
    seek.setAttribute('aria-valuetext', [position, ...names].join(', '));
    const delta = note.depth - (notes[i - 1]?.depth || 0);
    const phase = delta > .25 ? 'Descending' : delta < -.25 ? 'Ascending' : 'Level swim';
    // Leave a short reading window between chimes. A manual seek always
    // describes that exact beat rather than the previous discovery.
    const recent = advancing && !names.length && i < BEATS - 1
      ? notes.slice(Math.max(0, i - 2), i).findLast(n => n.marks.length) : null;
    const cue = recent?.marks ?? note.marks;
    caption.textContent = cue.length ? cue[0].name + (cue.length > 1 ? ` +${cue.length - 1}` : '')
      : i === 0 ? 'Entry' : i === BEATS - 1 ? 'Surface' : phase;
    duration.textContent = position;
    cursor.setAttribute('transform', `translate(${note.x} ${note.y})`);
    cursor.style.display = timer && (reduced.matches || window.oceanDiagnostics?.paused) ? 'none' : '';
    bars.querySelector('.played')?.classList.remove('played');
    bars.children[i].classList.add('played');
  }
  function paintButton() {
    play.querySelector('path').setAttribute('d', timer ? 'M4 3H8V17H4ZM12 3H16V17H12Z' : 'M5 3L17 10L5 17Z');
    const title = play.querySelector('span').textContent.toLowerCase();
    play.setAttribute('aria-label', (timer ? 'Pause ' : ended ? 'Replay ' : 'Play ') + title);
  }
  function pause() {
    if (timer) offset = elapsed();
    clearInterval(timer);
    timer = 0;
    audio?.pause();
    if (cursor && beat != null) show(beat);
    paintButton();
  }
  function reset() {
    pause();
    audio = null;
    if (url) URL.revokeObjectURL(url);
    url = null;
  }
  // A silent timeline works with ambient sound muted and if media playback
  // is unavailable. Never enable sound, unpause the world or change settings.
  function silent() {
    audio?.pause();
    audio = null;
    silentStart = performance.now() - offset * 1000;
    play.querySelector('span').textContent = 'Silent replay';
    paintButton();
  }
  function elapsed() { return audio ? audio.currentTime : (performance.now() - silentStart) / 1000; }
  function tick() {
    const t = elapsed();
    const i = Math.min(BEATS - 1, Math.floor(t / STEP));
    if (i !== beat) show(i, true);
    if (t >= SECONDS || audio?.ended) { ended = true; pause(); }
  }
  play.addEventListener('click', () => {
    if (timer) { pause(); return; }
    const sound = window.oceanAudio?.status();
    const level = sound?.enabled && !sound.paused ? sound.volume * Math.sqrt(sound.music) : 0;
    if (ended) offset = 0;
    ended = false;
    timer = setInterval(tick, 125);
    show(Math.min(BEATS - 1, Math.floor(offset / STEP)));
    if (!level || !window.Audio) { silent(); return; }
    play.querySelector('span').textContent = 'Dive song';
    paintButton();
    try {
      const song = audio ||= new Audio(file());
      song.volume = level;
      song.currentTime = offset;
      song.play().catch(() => { if (audio === song && timer && song.paused) silent(); });
    } catch { silent(); }
  });
  seek.addEventListener('input', () => {
    ended = false;
    show(seek.valueAsNumber);
    offset = beat * STEP;
    if (audio) audio.currentTime = offset;
    else silentStart = performance.now() - offset * 1000;
    paintButton();
  });
  save.addEventListener('click', () => {
    const link = document.createElement('a');
    link.href = file(); link.download = `dive-song-${number}.wav`; link.click();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && timer) pause(); });
  dialog.addEventListener('close', reset);

  return (record, svg, X, Y) => {
    reset();
    number = record.number;
    notes = composeDive(record, depthAt, sites);
    beat = null; ended = false; offset = 0;
    bars.replaceChildren();
    for (const note of notes) {
      note.x = X(note.time); note.y = Y(note.depth);
      const bar = document.createElement('i');
      bar.style.height = `${6 + note.pitch - SCALE.at(-1)}px`;
      if (note.marks.length) bar.className = 'marked';
      bars.append(bar);
    }
    svg.insertAdjacentHTML('beforeend', '<g class="song-cursor" aria-hidden="true" style="display:none"><circle r="6"/></g>');
    cursor = svg.querySelector('.song-cursor');
    play.querySelector('span').textContent = 'Dive song';
    paintButton();
    seek.value = 0; seek.setAttribute('aria-valuetext', 'Start of dive');
    caption.textContent = notes.some(note => note.marks.length) ? 'Deeper notes as you dive. Chimes mark discoveries.' : 'Listen to the notes fall as you descend.';
    duration.textContent = SECONDS + 's';
  };
}
