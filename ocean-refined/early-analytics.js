// The delayed SDK should keep meaningful early actions even after a fast scroll. Preserve
// the prior overall cap; coalesce only startup milestones, never the live funnel.
const INTENT_EVENTS = new Set([
  'resume_clicked', 'contact_clicked', 'project_link_clicked', 'project_previewed',
  'portfolio_section_opened', 'project_opened', 'dive_started', 'dive_completed',
  'tour_started', 'tour_step', 'tour_ended', 'feedback_started', 'feedback_submit_attempted', 'feedback_saved', 'feedback_submit_failed', 'faq_question_submitted', 'faq_answer_completed', 'faq_answer_failed', 'faq_answer_cancelled', 'artifact_collected',
  'reef_photo_taken', 'reef_photo_downloaded', 'reef_photo_shared', 'article_audio_clicked', 'article_audio_started',
]);
const EARLY_ACTIONS = new Set(['open_project', 'open_ocean', 'open_writing', 'open_article', 'open_bookshelf', 'open_home', 'resume_download', 'resume_open', 'email', 'linkedin', 'project_link']);
const isIntent = (event, properties) => INTENT_EVENTS.has(event) || event === 'reading_cta_clicked' && EARLY_ACTIONS.has(properties.action);
function milestone(event, properties) {
  if (event !== 'reading_scroll_depth' && event !== 'reading_section_reached') return null;
  return [event, properties.project_id ?? '', properties.section ?? ''].join(':');
}

export function createEarlyAnalytics({limit = 20, reserve = 8} = {}) {
  const queue = [];
  return {
    add(event, properties) {
      const key = milestone(event, properties);
      if (key) {
        const i = queue.findIndex(item => item.key === key);
        if (i !== -1) {
          if (properties.progress <= queue[i].properties.progress) return;
          queue.splice(i, 1);
        }
      }
      const intent = isIntent(event, properties);
      if (!intent && queue.reduce((n, item) => n + Number(!item.intent), 0) >= limit - reserve) return;
      if (queue.length >= limit) {
        if (!intent) return;
        const earliestAmbient = queue.findIndex(item => !item.intent);
        queue.splice(Math.max(0, earliestAmbient), 1);
      }
      queue.push({event, properties, key, intent});
    },
    drain() {
      return queue.splice(0).map(({event, properties}) => [event, properties]);
    },
    clear() { queue.length = 0; },
  };
}
