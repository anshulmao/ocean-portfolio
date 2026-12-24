const panel = document.querySelector('[data-faq-ai]');
const root = panel?.querySelector('[data-faq-ai-root]');
if (panel && root) {
  let loading = false;
  let mounted = false;
  async function loadFaq() {
    if (!panel.open || loading || mounted) return;
    loading = true;
    root.textContent = 'Loading…';
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = panel.dataset.faqStyle;
    const stylesReady = new Promise((resolve, reject) => {
      style.onload = resolve;
      style.onerror = reject;
      document.head.append(style);
    });
    try {
      const [{mount}] = await Promise.all([import(panel.dataset.faqModule), stylesReady]);
      mount(root);
      mounted = true;
    } catch {
      style.remove();
      root.textContent = 'The FAQ could not load. Close it and reopen to retry.';
    } finally {
      loading = false;
    }
  }
  panel.addEventListener('toggle', loadFaq);
  void loadFaq();
}
