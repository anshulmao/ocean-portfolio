import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createEarlyAnalytics} from '../ocean-refined/early-analytics.js';

test('fast scrolling cannot starve early résumé, contact or case intents', () => {
  const pending = createEarlyAnalytics();
  for (let i=0; i<30; i++) {
    for (const progress of [0, 25, 50, 75, 100]) pending.add('reading_section_reached', {section: 'section-' + i, progress});
  }
  pending.add('reading_cta_clicked', {action: 'open_project', target_project: 'rae'});
  pending.add('resume_clicked', {action: 'download'});
  pending.add('contact_clicked', {channel: 'email'});
  const events = pending.drain();
  assert.ok(events.length <= 20);
  assert.deepEqual(events.slice(-3), [['reading_cta_clicked', {action: 'open_project', target_project: 'rae'}],
    ['resume_clicked', {action: 'download'}], ['contact_clicked', {channel: 'email'}]]);
  assert.equal(events[0][1].progress, 100);
  assert.deepEqual(pending.drain(), []);
});
test('reserved capacity preserves high-priority events with a 20-event hard cap', () => {
  const pending = createEarlyAnalytics();
  for (let i=0; i<30; i++) pending.add('reading_scroll_depth', {project_id: 'case-' + i, progress: 100});
  for (let i=0; i<9; i++) pending.add('project_link_clicked', {destination: 'host-' + i});
  pending.add('reading_performance', {ready_ms: 1});
  const events = pending.drain();
  assert.equal(events.length, 20);
  assert.equal(events.filter(([name]) => name === 'project_link_clicked').length, 9);
});
test('clear drops every queued event without sending it', () => {
  const pending = createEarlyAnalytics();
  pending.add('contact_clicked', {channel: 'email'});
  pending.clear();
  assert.deepEqual(pending.drain(), []);
});
