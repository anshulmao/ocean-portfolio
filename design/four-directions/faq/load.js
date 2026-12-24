const panel = document.querySelector('[data-faq-ai]');
const root = panel?.querySelector('[data-faq-ai-root]');
if (panel && root) {
  let loading = false;
  let mounted = false;
  async function loadFaq() {
    if (!panel.open || loading || mounted) return;
    loading = true;
    root.textContent = '';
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
      const retry = document.createElement('button');
      retry.textContent = 'Could not load. Try again';
      retry.onclick = loadFaq;
      root.replaceChildren(retry);
    } finally {
      loading = false;
    }
  }
  panel.addEventListener('toggle', () => {
    if (mounted && panel.open) root.querySelector('textarea')?.focus({preventScroll: true});
    else void loadFaq();
  });
  void loadFaq();
}
