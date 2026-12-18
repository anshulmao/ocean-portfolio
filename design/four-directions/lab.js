const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const motion = document.querySelector('[data-motion]');
let paused = false;
function renderMotion() {
  const stopped = reduce.matches || paused;
  document.body.classList.toggle('motion-off', stopped);
  document.body.classList.toggle('motion-on', !stopped);
  if (motion) {
    motion.hidden = false;
    motion.disabled = reduce.matches;
    motion.title = reduce.matches ? 'Reduced motion on' : paused ? 'Play motion' : 'Pause motion';
    motion.setAttribute('aria-label', motion.title);
  }
}
motion?.addEventListener('click', () => {
  paused = !paused;
  renderMotion();
});
reduce.addEventListener('change', renderMotion);
renderMotion();

const each = (selector) => Array.from(document.querySelectorAll(selector));
const previews = each('[data-preview]');
const rows = each('.index-work .project');
if (rows.length) {
  const small = matchMedia('(max-width:760px)');
  const panel = document.querySelector('.proof');
  let current = rows.find((row) => '#' + row.id === location.hash) || rows[0];
  function preview(selected) {
    current = selected;
    rows.forEach((row, i) => {
      const active = row === selected;
      const button = row.querySelector('.peek');
      row.classList.toggle('active', active);
      button.hidden = !small.matches;
      button.setAttribute('aria-expanded', String(active));
      button.textContent = active ? '−' : '+';
      previews[i].hidden = !active;
    });
  }
  function layout() {
    previews.forEach((item, i) => (small.matches ? rows[i] : panel).append(item));
    preview(current || rows[0]);
  }
  layout();
  small.addEventListener('change', layout);
  for (const row of rows) {
    const show = () => {
      if (!small.matches) preview(row);
    };
    row.addEventListener('pointerenter', show);
    row.addEventListener('focusin', show);
    row.querySelector('.peek').addEventListener('click', () => {
      preview(row === current ? null : row);
      if (row.getBoundingClientRect().top < 0) row.scrollIntoView({ block: 'start' });
    });
  }
}
const deck = each('[data-card]');
if (deck.length) {
  const link = document.querySelector('[data-card-link]');
  document.querySelector('.controls').hidden = false;
  for (const button of each('[data-step]'))
    button.addEventListener('click', () => {
      for (const card of deck) {
        const slot =
          (Number(card.dataset.slot) - Number(button.dataset.step) + deck.length) % deck.length;
        card.dataset.slot = slot;
        if (slot === 0) {
          link.href = document.getElementById('file-' + card.dataset.card).querySelector('a').href;
          link.textContent = 'Open ' + card.querySelector('strong').textContent;
        }
      }
    });
}
const selectors = each('[data-index]');
if (selectors.length) {
  document.querySelector('.selectors').hidden = false;
  for (const button of selectors)
    button.addEventListener('click', () => {
      for (const b of selectors) b.setAttribute('aria-pressed', String(b === button));
      for (const m of each('[data-metric]')) m.hidden = m.dataset.metric !== button.dataset.index;
    });
}
