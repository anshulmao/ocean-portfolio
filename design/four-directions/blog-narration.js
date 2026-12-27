const clock = seconds => {
  const value = Math.max(0, Math.floor(seconds || 0));
  return Math.floor(value / 60) + ':' + String(value % 60).padStart(2, '0');
};

for (const player of document.querySelectorAll('[data-narration]')) {
  const button = player.querySelector('[data-narration-play]');
  const icon = player.querySelector('[data-narration-icon]');
  const label = player.querySelector('[data-narration-label]');
  const media = player.querySelector('[data-narration-media]');
  const controls = player.querySelector('[data-narration-controls]');
  const seek = player.querySelector('[data-narration-seek]');
  const speed = player.querySelector('[data-narration-speed]');
  const time = player.querySelector('[data-narration-time]');
  const status = player.querySelector('[data-narration-status]');
  const expectedDuration = Number(player.dataset.duration);
  let state = 'idle', started = false;
  player.hidden = false;

  function showState(next, message = '') {
    state = next;
    const playing = next === 'playing';
    icon.textContent = playing ? 'Ⅱ' : '▶';
    label.textContent = next === 'idle' ? 'Listen to this article' :
      next === 'loading' ? 'Cancel loading' : playing ? 'Pause' :
      next === 'error' ? 'Retry narration' : 'Play';
    status.textContent = message;
    seek.disabled = media.readyState < 1 || next === 'error';
  }

  function updateProgress() {
    const duration = Number.isFinite(media.duration) ? media.duration : expectedDuration;
    seek.max = String(duration);
    seek.value = String(media.currentTime);
    seek.setAttribute('aria-valuetext', clock(media.currentTime) + ' of ' + clock(duration));
    time.textContent = clock(media.currentTime) + ' / ' + clock(duration);
  }

  function fail() {
    media.pause();
    showState('error', 'Narration unavailable. You can still read the article.');
  }

  button.addEventListener('click', () => {
    if (state === 'loading' || state === 'playing') {
      media.pause();
      showState('paused');
      return;
    }
    if (!started || state === 'error') {
      // No source attribute or audio bytes until this synchronous user gesture.
      media.src = player.dataset.audioSrc;
      started = true;
      controls.hidden = false;
    }
    showState('loading', 'Loading narration…');
    media.playbackRate = Number(speed.value);
    media.play().catch(error => {
      if (error.name !== 'AbortError') fail();
    });
  });
  media.addEventListener('loadedmetadata', () => {
    if (!Number.isFinite(media.duration) || Math.abs(media.duration - expectedDuration) > 1.5) {
      fail();
      media.removeAttribute('src');
      media.load();
      return;
    }
    updateProgress();
    seek.disabled = false;
  });
  media.addEventListener('playing', () => { showState('playing'); updateProgress(); });
  media.addEventListener('pause', () => {
    if (state !== 'error' && state !== 'idle') showState('paused');
  });
  media.addEventListener('ended', () => { showState('paused'); updateProgress(); });
  media.addEventListener('timeupdate', updateProgress);
  media.addEventListener('waiting', () => { if (state === 'playing') showState('loading', 'Buffering narration…'); });
  media.addEventListener('error', fail);
  seek.addEventListener('input', () => { media.currentTime = Number(seek.value); updateProgress(); });
  speed.addEventListener('change', () => { media.playbackRate = Number(speed.value); });
  window.addEventListener('pagehide', () => { media.pause(); if (state !== 'error' && state !== 'idle') showState('paused'); });
}
