// The landing retains the production analytics/privacy integration; redirects do not run it.
if (!document.documentElement.hasAttribute('data-portfolio-redirecting')) {
  await import('/analytics.js');
  const feedback = document.querySelector('main > .feedback-entry');
  const slot = document.querySelector('[data-daybreak-feedback-slot]');
  if (feedback && slot) slot.append(feedback);
}
