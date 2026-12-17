export const phoneLayout = matchMedia('(max-width: 700px), (pointer: coarse) and (max-width: 950px) and (max-height: 500px)');

const hero = document.querySelector('.hero');
const choices = document.getElementById('surface-choices');
const map = document.getElementById('surface-map');
function setChoices(open) {
  if (!hero || !choices) return;
  hero.toggleAttribute('data-choices-open', open);
  choices.setAttribute('aria-expanded', String(open));
}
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
