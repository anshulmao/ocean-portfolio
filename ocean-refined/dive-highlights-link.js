// The alternate reading-site link is an invitation, not an automatic dive. Keep this
// separate from the chart planner so a copy or route change cannot invalidate its cache.
export function installHighlightsLink(start) {
  if (!globalThis.MutationObserver || !globalThis.location) return;
  let prompt = null, held = false;
  function readLink() {
    const state = window.oceanDiagnostics, api = window.oceanControls;
    if (location.hash.toLowerCase() !== '#highlights' || !state?.ready || api?.getMode() !== 'surface'
      || document.querySelector('dialog[open]') || prompt?.open) return;
    if (!prompt) {
      prompt = document.createElement('dialog');
      prompt.className = 'dive-prompt holo holo--reading';
      prompt.style.setProperty('--signal', '#c9a2ff');
      prompt.setAttribute('aria-labelledby','highlights-prompt-title');
      prompt.innerHTML = '<p class="holo-label">Guided highlights</p><h2 id="highlights-prompt-title">Take the short dive</h2><p class="prompt-note">One marine encounter, the wreck, and a look at Rae. About a minute of swimming.</p><div><button type="button" class="holo-chip holo-chip--go" data-start>Start dive <span aria-hidden="true">→</span></button><button type="button" class="holo-chip" data-leave>Not now</button></div>';
      document.body.append(prompt);
      const release = () => { if (held) { held = false; window.oceanControls?.setInterfaceOpen(false); } };
      prompt.addEventListener('close',release);
      prompt.querySelector('[data-start]').addEventListener('click',() => {
        release(); prompt.close();
        window.oceanDiveSummary?.close(true);
        start({mode:'highlights'});
      });
      prompt.querySelector('[data-leave]').addEventListener('click',() => prompt.close());
    }
    held = true; api.setInterfaceOpen(true);
    prompt.showModal();
    prompt.querySelector('[data-start]').focus();
  }
  // Readiness is published after the first drawable surface. Observe it without an extra clock.
  if (!window.oceanDiagnostics?.ready) {
    const observer = new MutationObserver(() => {
      if (window.oceanDiagnostics?.ready) { observer.disconnect(); readLink(); }
    });
    observer.observe(document.body, {attributes:true, attributeFilter:['data-ready']});
  }
  readLink();
  addEventListener('hashchange',readLink);
}
