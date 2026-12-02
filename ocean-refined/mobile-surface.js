export const phoneLayout = matchMedia('(max-width: 700px), (pointer: coarse) and (max-width: 950px) and (max-height: 500px)');

const hero = document.querySelector('.hero');
const choices = document.getElementById('surface-choices');
const map = document.getElementById('surface-map');
const guided = document.getElementById('guided-dive');
const group = choices?.closest('.surface-plan');
const outline = group?.querySelector('.surface-plan-outline path');

function drawOutline() {
  if (!outline || choices.getAttribute('aria-expanded') !== 'true') return;
  const origin = group.getBoundingClientRect();
  const plan = choices.getBoundingClientRect();
  const left = guided.getBoundingClientRect();
  const right = map.getBoundingClientRect();
  // Trace two padded capsules. The shoulders join them in the gap between rows.
  const planPadding = 5;
  const rowPadding = 7;
  const top = plan.top - origin.top - planPadding;
  const planLeft = plan.left - origin.left - planPadding;
  const planRight = plan.right - origin.left + planPadding;
  const planRadius = plan.height / 2 + planPadding;
  const shoulder = plan.bottom - origin.top + 1;
  const rowTop = Math.min(left.top, right.top) - origin.top - rowPadding;
  const rowBottom = Math.max(left.bottom, right.bottom) - origin.top + rowPadding;
  const rowRadius = (rowBottom - rowTop) / 2;
  const rowLeft = left.left - origin.left - rowPadding + rowRadius;
  const rowRight = right.right - origin.left + rowPadding - rowRadius;
  const curve = (rowTop - shoulder) * .65;

  outline.setAttribute('d', [
    `M ${planLeft + planRadius} ${top} H ${planRight - planRadius}`,
    `A ${planRadius} ${planRadius} 0 0 1 ${planRight} ${top + planRadius} V ${shoulder}`,
    `C ${planRight} ${shoulder + curve} ${rowRight} ${rowTop} ${rowRight} ${rowTop}`,
    `A ${rowRadius} ${rowRadius} 0 0 1 ${rowRight} ${rowBottom} H ${rowLeft}`,
    `A ${rowRadius} ${rowRadius} 0 0 1 ${rowLeft} ${rowTop}`,
    `C ${rowLeft} ${rowTop} ${planLeft} ${shoulder + curve} ${planLeft} ${shoulder}`,
    `V ${top + planRadius} A ${planRadius} ${planRadius} 0 0 1 ${planLeft + planRadius} ${top} Z`,
  ].join(' '));
}

function setChoices(open) {
  if (!hero || !choices) return;
  hero.toggleAttribute('data-choices-open', open);
  choices.setAttribute('aria-expanded', String(open));
  if (open) drawOutline();
}
if (group) new ResizeObserver(drawOutline).observe(group);
choices?.addEventListener('click', () => setChoices(!hero.hasAttribute('data-choices-open')));
map?.addEventListener('click', () => window.oceanPlan?.open());
if (choices) choices.disabled = false;
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && hero?.hasAttribute('data-choices-open') && !document.querySelector('dialog[open]')) {
    setChoices(false);
    choices.focus();
  }
});
new MutationObserver(() => {
  if (document.body.dataset.submerged === 'true' || document.body.dataset.exploring === 'true') setChoices(false);
}).observe(document.body, { attributes: true, attributeFilter: ['data-exploring', 'data-submerged'] });
phoneLayout.addEventListener('change', () => setChoices(false));
