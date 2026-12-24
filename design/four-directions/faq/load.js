const panel = document.querySelector('[data-faq-ai]');
const root = panel?.querySelector('[data-faq-ai-root]');
if (panel && root) {
  // Accept typing immediately, even before the response components arrive.
  const field = root.querySelector('textarea');
  const send = root.querySelector('button');
  let pending;
  let submitted = false;
  field.disabled = false;
  field.addEventListener('input', () => { send.disabled = !field.value.trim(); });
  function submit(event) {
    event.preventDefault();
    if (!field.value.trim()) return;
    submitted = true;
    void load();
  }
  field.form.addEventListener('submit', submit);
  field.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) submit(event);
  });

  function load() {
    if (pending) return pending;
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = panel.dataset.faqStyle;
    const ready = new Promise((resolve, reject) => {
      style.onload = resolve;
      style.onerror = reject;
      document.head.append(style);
    });
    pending = Promise.all([import(panel.dataset.faqModule), ready]).then(([{mount}]) => {
      mount(root, field.value, document.activeElement === field, submitted);
    }).catch(() => {
      style.remove();
      pending = null;
      submitted = false;
      field.setCustomValidity('Could not load the FAQ. Press send to retry.');
      field.reportValidity();
      field.setCustomValidity('');
    });
    return pending;
  }
  field.addEventListener('focus', load);
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        void load();
      }
    }, {rootMargin: '350px'});
    observer.observe(panel);
  }
}
