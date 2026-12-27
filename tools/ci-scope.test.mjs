import assert from 'node:assert/strict';
import {test} from 'node:test';
import {detectScope, scopeFor} from './ci-scope.mjs';

test('reading-only changes preserve the reduced PR reviewer path', () => {
  assert.equal(scopeFor(['README.md', 'writing/rim-rush.json', 'writing/media/rim-rush.webp',
    'design/four-directions/blog.css', 'design/four-directions/daybreak.css',
    'design/four-directions/daybreak-project.css', 'design/four-directions/daybreak-controls.css']), 'reading');
});

test('anything shared, unknown or executable forces full coverage', () => {
  for (const path of [
    'ocean-refined/portfolio-content.js', 'ocean-refined/assets/portfolio/rim-rush.webp',
    'design/four-directions/portfolio-ui.css', 'design/four-directions/common.css',
    'writing/media/article.js', 'writing/media/private/image.png', 'writing/article.json.js',
    'tools/render-bookshelf.mjs', 'tools/build.mjs', '.github/workflows/ci.yml',
    'api/ask.mjs', 'package-lock.json',
  ]) assert.equal(scopeFor(['writing/rim-rush.json', path]), 'full', path);
  assert.equal(scopeFor([]), 'full');
});

const base = 'a'.repeat(40);
test('only classify changes to the verified PR merge result', () => {
  const calls = [];
  const git = args => {
    calls.push(args);
    return args[0] === 'rev-parse' ? base + '\n' : 'writing/rim-rush.json\0';
  };
  assert.equal(detectScope({event: 'pull_request', base, git}), 'reading');
  assert.deepEqual(calls, [
    ['rev-parse', 'HEAD^1'],
    ['diff', '--name-only', '-z', '--no-renames', base, 'HEAD', '--'],
  ]);
  for (const event of ['push', 'workflow_dispatch', 'schedule', 'merge_group']) {
    assert.equal(detectScope({event, base, git}), 'full');
  }
});

test('missing base, mismatch or diff failure is fail-safe', () => {
  assert.equal(detectScope({event: 'pull_request', git: () => base}), 'full');
  assert.equal(detectScope({event: 'pull_request', base, git: () => 'b'.repeat(40)}), 'full');
  assert.equal(detectScope({event: 'pull_request', base, git: args => {
    if (args[0] === 'diff') throw Error('unavailable');
    return base;
  }}), 'full');
});
