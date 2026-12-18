// All figures restate the cleared, longer case narratives in portfolio-content.js. The quick
// view preserves who did what and the difference between a measured outcome and attribution.
export const FEATURED_EVIDENCE = {
  rae: {
    label: 'Enterprise AI',
    metric: '15 to 175',
    hero: 'Monthly active users recovered across product and rollout.',
    context: 'A sales assistant for 350+ registered CelcomDigi users.',
    part: 'I led product, ran discovery, and worked on prompts, routing, retrieval and evaluations with engineering.',
    change: 'We replaced manual AI mode selection with automatic routing and retested on 104 cases in three languages.',
    outcome: 'Monthly active users recovered from 15 to 175 through the broader product and enablement effort.',
    caveat: 'Adoption is measured. This is not an isolated effect of routing, and there is no comparable before-and-after response score.',
    before: ['Choose an AI mode', 'Ask your question'],
    after: ['Ask your question', 'Rae routes it'],
    artifactHeading: 'One question, one starting point',
  },
  reengage: {
    label: 'Lead qualification',
    metric: '219 leads',
    hero: 'In the Aug–Oct 2026 live pilot.',
    context: 'An assistant on CelcomDigi’s business website helps visitors choose mobile plans and leaves qualified leads for sales.',
    part: 'I owned delivery, conversation design, and iteration. The Head of Product set the initial concept and scope.',
    change: 'We shortened qualification and cut the lead form from seven fields to three.',
    outcome: 'The Aug–Oct 2026 pilot recorded 219 leads. Form completion rose from 25% to 46% after simplification.',
    caveat: 'Lead counts and completion are pilot and journey metrics, not sales or revenue.',
    before: ['Qualify', 'Extra step', 'Seven-field form'],
    after: ['Qualify', 'Three-field form', 'Handoff to sales'],
    artifactHeading: 'A shorter path to the sales team',
  },
};
