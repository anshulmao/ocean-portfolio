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
  // The assistant is a large bundle that most visitors never use, so reaching this part of the page is not enough to
  // fetch it. Reaching for the field is: a pointer over it, a touch on it, focus in it, or a question sent.
  field.addEventListener('focus', load);
  for (const type of ['pointerenter', 'touchstart']) panel.addEventListener(type, load, {once: true, passive: true});
}
