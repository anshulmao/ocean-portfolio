const clock = seconds => {
  const value = Math.max(0, Math.floor(seconds || 0));
  return Math.floor(value / 60) + ':' + String(value % 60).padStart(2, '0');
};

for (const player of document.querySelectorAll('[data-narration]')) {
  const button = player.querySelector('[data-narration-play]');
  const icon = player.querySelector('[data-narration-icon]');
  const label = player.querySelector('[data-narration-label]');
  const media = player.querySelector('[data-narration-media]');
  const reveal = [...player.querySelectorAll('[data-narration-reveal]')];
  const seek = player.querySelector('[data-narration-seek]');
  const speed = player.querySelector('[data-narration-speed]');
  const voice = player.querySelector('[data-narration-voice]');
  const durationLabel = player.querySelector('[data-narration-duration]');
  const time = player.querySelector('[data-narration-time]');
  const status = player.querySelector('[data-narration-status]');
  let active = voice.selectedOptions[0], expectedDuration = Number(active.dataset.duration);
  let state = 'idle', started = false, wantedPlayback = false, generation = 0;
  player.hidden = false;
  let expanded = false;

  function showState(next, message = '') {
    state = next;
    player.dataset.state = next;
    const playing = next === 'playing';
    icon.setAttribute('d', playing ? 'M6 4H10V20H6ZM14 4H18V20H14Z' : 'M7 4L20 12L7 20Z');
    label.textContent = next === 'idle' ? 'Play' :
      next === 'loading' ? 'Stop' : playing ? 'Pause' :
      next === 'error' ? 'Retry' : 'Play';
    button.setAttribute('aria-label', next === 'loading' ? 'Cancel narration loading' : playing ? 'Pause article narration' : next === 'error' ? 'Retry narration' : 'Play article narration');
    status.textContent = message;
    seek.disabled = !started || media.readyState < 1 || next === 'error';
  }

  function updateProgress() {
    const duration = started && Number.isFinite(media.duration) ? media.duration : expectedDuration;
    const position = started ? media.currentTime : 0;
    seek.max = String(duration);
    seek.value = String(position);
    seek.style.setProperty('--narration-progress', Math.min(100, position / duration * 100) + '%');
    seek.setAttribute('aria-valuetext', clock(position) + ' of ' + clock(duration));
    time.textContent = clock(position);
    durationLabel.textContent = clock(duration);
  }

  function fail() {
    wantedPlayback = false;
    media.pause();
    showState('error', 'Narration unavailable. You can still read the article.');
  }

  function resetTrack() {
    generation++;
    wantedPlayback = false;
    started = false;
    media.pause();
    // Clearing the prior source cancels active fetch/decoding. A newly selected
    // voice remains idle and unfetched until the visitor explicitly presses play.
    if (media.hasAttribute('src')) {
      media.removeAttribute('src');
      media.load();
    }
    expectedDuration = Number(active.dataset.duration);
    durationLabel.textContent = clock(expectedDuration);
    showState('idle');
    updateProgress();
  }

  voice.addEventListener('change', () => {
    const next = voice.selectedOptions[0];
    if (next === active) return;
    active = next;
    resetTrack();
  });

  function expandPlayer() {
    if (expanded) return;
    expanded = true;
    const initialWidth = button.getBoundingClientRect().width;
    // The very same DOM button retains focus and smoothly shrinks into the
    // transport row. Measure the entry pill instead of guessing font metrics.
    button.style.inlineSize = initialWidth + 'px';
    button.getBoundingClientRect();
    player.dataset.expanded = 'true';
    button.setAttribute('aria-expanded', 'true');
    reveal.forEach(element => { element.inert = false; });
    button.style.inlineSize = 'var(--narration-play-width)';
  }

  button.addEventListener('click', () => {
    expandPlayer();
    if (state === 'loading' || state === 'playing') {
      wantedPlayback = false;
      generation++;
      media.pause();
      showState('paused');
      return;
    }
    if (!started || state === 'error') {
      // No source attribute or audio bytes until this synchronous user gesture.
      media.src = active.dataset.src;
      started = true;
    }
    wantedPlayback = true;
    const attempt = ++generation;
    showState('loading', 'Loading narration…');
    media.playbackRate = Number(speed.value);
    media.play().catch(error => {
      if (attempt === generation && wantedPlayback && error.name !== 'AbortError') fail();
    });
  });
  media.addEventListener('loadedmetadata', () => {
    if (!started) return;
    if (!Number.isFinite(media.duration) || Math.abs(media.duration - expectedDuration) > 1.5) {
      fail();
      media.removeAttribute('src');
      media.load();
      return;
    }
    updateProgress();
    seek.disabled = false;
  });
  media.addEventListener('playing', () => {
    if (!started || !wantedPlayback) { media.pause(); return; }
    showState('playing'); updateProgress();
  });
  media.addEventListener('pause', () => {
    if (started && state !== 'error' && state !== 'idle' && !wantedPlayback) showState('paused');
  });
  media.addEventListener('ended', () => { if (started && media.ended) { wantedPlayback = false; showState('paused'); updateProgress(); } });
  media.addEventListener('timeupdate', () => { if (started && !media.seeking) updateProgress(); });
  media.addEventListener('seeked', () => { if (started) updateProgress(); });
  media.addEventListener('waiting', () => { if (wantedPlayback && state === 'playing') showState('loading', 'Buffering narration…'); });
  media.addEventListener('error', () => { if (started) fail(); });
  seek.addEventListener('input', () => {
    if (!started) return;
    const position = Number(seek.value);
    media.currentTime = position;
    const duration = Number.isFinite(media.duration) ? media.duration : expectedDuration;
    seek.setAttribute('aria-valuetext', clock(position) + ' of ' + clock(duration));
    seek.style.setProperty('--narration-progress', Math.min(100, position / duration * 100) + '%');
    time.textContent = clock(position);
  });
  speed.addEventListener('change', () => { media.playbackRate = Number(speed.value); });
  window.addEventListener('pagehide', () => { wantedPlayback = false; media.pause(); if (started && state !== 'error') showState('paused'); });
}
