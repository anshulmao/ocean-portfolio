import {services} from './services-config.js';

import {track} from './analytics.js';

async function submit(kind, body, headers = {}) {
  const route = kind === 'feedback-v2' ? 'feedback' : kind;
  let response;
  try {
    response = await fetch(`${services.supabaseURL}/functions/v1/portfolio-intake/${kind}`, {
      method:'POST', headers:{apikey:services.supabaseKey, ...headers}, body,
      signal:AbortSignal.timeout(20000),
    });
  } catch (error) {
    const reason = error.name === 'TimeoutError' ? 'timeout' : 'network';
    track('intake_failed', {route, reason});
    throw Error(reason === 'timeout' ? 'The request timed out. Please try again.' : 'Could not connect to the submission service. Please try again.');
  }
  const result = await response.json().catch(()=>({}));
  if (!response.ok || result.saved !== true) {
    const reason = response.ok ? 'invalid_response' : response.status >= 500 ? 'server' : 'rejected';
    track('intake_failed', {route, reason, status:response.status});
    throw Error(result.error || 'Could not save your submission. Please try again.');
  }
  return result;
}
export function sendFeedback(record) {
  return submit('feedback', JSON.stringify(record), {'Content-Type':'application/json'});
}
export function sendFeedbackWithCategory(record) {
  return submit('feedback-v2', JSON.stringify(record), {'Content-Type':'application/json'});
}
// A shared reef photo may carry a short note (up to NOTE_WORDS words), sent URI-encoded in a header beside the JPEG.
export const NOTE_WORDS = 40;
export const wordCount = text => (String(text).match(/\S+/g) || []).length;
export function sendPhoto(blob, note = '', id = crypto.randomUUID()) {
  const text = String(note).trim(), headers = {'Content-Type':'image/jpeg', 'x-request-id':id};
  if (text) headers['x-photo-note'] = encodeURIComponent(text);
  return submit('photo', blob, headers);
}
