const clock = seconds => {
  const value = Math.max(0, Math.floor(seconds || 0));
  return Math.floor(value / 60) + ':' + String(value % 60).padStart(2, '0');
};

// Native buttons plus a single-select listbox keep the menu themed on iOS
// without invoking the system picker. Focus follows the active option; only
// Enter/Space/tap commits a value. Tab/outside click/Escape close the popup.
function mountMenu(menu, onChange) {
  const trigger = menu.querySelector('[data-menu-trigger]');
  const list = menu.querySelector('[role="listbox"]');
  const options = [...list.querySelectorAll('[role="option"]')];
  let selected = options.find(option => option.getAttribute('aria-selected') === 'true') ?? options[0];
  let open = false;
  const hide = (restore = false) => {
    if (!open) return;
    open = false;
    list.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (restore) trigger.focus({preventScroll:true});
  };
  const show = () => {
    open = true;
    list.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    selected.focus({preventScroll:true});
  };
  const select = option => {
    if (option !== selected) {
      selected.setAttribute('aria-selected', 'false');
      selected = option;
      selected.setAttribute('aria-selected', 'true');
      menu.dataset.value = selected.dataset.value;
      trigger.querySelector('[data-menu-value]').textContent = selected.querySelector('span').textContent;
      trigger.setAttribute('aria-label', trigger.dataset.menuName + ': ' + selected.getAttribute('aria-label'));
      onChange(selected);
    }
    hide(true);
  };
  trigger.addEventListener('click', () => { if (open) hide(true); else show(); });
  trigger.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) show();
    }
  });
  list.addEventListener('click', event => {
    const option = event.target.closest('[role="option"]');
    if (option && list.contains(option)) select(option);
  });
  list.addEventListener('keydown', event => {
    const index = options.indexOf(document.activeElement);
    if (event.key === 'Escape') { event.preventDefault(); hide(true); return; }
    if (event.key === 'Tab') {
      // Focus returns to the trigger before native Tab moves to the next control.
      hide(true); return;
    }
    let next;
    if (event.key === 'ArrowDown') next = options[Math.min(options.length-1, index+1)];
    else if (event.key === 'ArrowUp') next = options[Math.max(0,index-1)];
    else if (event.key === 'Home') next = options[0];
    else if (event.key === 'End') next = options.at(-1);
    else if ((event.key === 'Enter' || event.key === ' ') && index >= 0) {
      event.preventDefault(); select(options[index]); return;
    } else if (/^[a-z0-9]$/i.test(event.key)) next = options.find(option => option.textContent.trim().toLowerCase().startsWith(event.key.toLowerCase()));
    if (next) { event.preventDefault(); next.focus({preventScroll:true}); }
  });
  menu.addEventListener('focusout', event => {
    if (event.relatedTarget && !menu.contains(event.relatedTarget)) hide();
  });
  document.addEventListener('pointerdown', event => { if (!menu.contains(event.target)) hide(); });
  return { get selected() { return selected; }, get value() { return selected.dataset.value; } };
}

for (const player of document.querySelectorAll('[data-narration]')) {
  const button = player.querySelector('[data-narration-play]');
  const icon = player.querySelector('[data-narration-icon]');
  const label = player.querySelector('[data-narration-label]');
  const media = player.querySelector('[data-narration-media]');
  const reveal = [...player.querySelectorAll('[data-narration-reveal]')];
  const seek = player.querySelector('[data-narration-seek]');
  const speedMenu = player.querySelector('[data-narration-speed]');
  const voiceMenu = player.querySelector('[data-narration-voice]');
  const durationLabel = player.querySelector('[data-narration-duration]');
  const time = player.querySelector('[data-narration-time]');
  const status = player.querySelector('[data-narration-status]');
  let active = voiceMenu.querySelector('[aria-selected="true"]'), expectedDuration = Number(active.dataset.duration);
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

  mountMenu(voiceMenu, next => {
    if (next === active) return;
    active = next;
    resetTrack();
  });
  const speed = mountMenu(speedMenu, option => {
    media.playbackRate = Number(option.dataset.value);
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
  function recoverBufferedPlayback() {
    // Some WebKit seeks emit waiting, seeked/timeupdate and resume the media
    // without another playing event. Do not strand the visible control in
    // Stop/loading when the requested track has resumed and has usable data.
    if (started && wantedPlayback && state === 'loading' && !media.paused && !media.seeking && media.readyState >= 2) {
      showState('playing');
    }
  }
  media.addEventListener('canplay',recoverBufferedPlayback);
  media.addEventListener('timeupdate', () => {
    if (started && !media.seeking) { recoverBufferedPlayback(); updateProgress(); }
  });
  media.addEventListener('seeked', () => {
    if (started) { recoverBufferedPlayback(); updateProgress(); }
  });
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
  window.addEventListener('pagehide', () => { wantedPlayback = false; media.pause(); if (started && state !== 'error') showState('paused'); });
}
