// How the island's finds are noticed, without a browser: node --test tools/test-island-finds.mjs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCall, reach} from '../ocean-refined/shore-glint.js';

const shell = {name: 'shell'}, bell = {name: 'bell'};
// Walk through distances one second apart and return what was heard at each.
function walk(call, distances, {thing = shell, side = 0, from = 0, every = 1.5} = {}) {
  return distances.map((distance, i) => call(thing, distance, side, from + i * every));
}

test('a find is heard once within reach, and again only for each stretch closer', () => {
  const call = createCall();
  assert.equal(call(null, reach, 0, 0), null, 'with nothing near it is quiet');
  const [first, ...still] = walk(call, [13, 13, 13, 12.8], {from: 2});
  assert.equal(first.first, true);
  assert.deepEqual(still, [null, null, null], 'standing still is silent');
  const closer = walk(call, [11, 9, 7, 5], {from: 20});
  assert.ok(closer.every(heard => heard && !heard.first), 'each stretch closer is answered');
  assert.ok(closer.every((heard, i) => heard.near > (closer[i - 1] ?? first).near && heard.near <= 1), 'and each is fuller than the one before');
  assert.deepEqual(walk(call, [6, 8, 10, 13], {from: 40}), [null, null, null, null], 'walking away is silent');
  assert.ok(walk(call, [11], {from: 60})[0], 'coming back is answered again');
  assert.deepEqual(walk(call, [2.6, 1], {from: 70}), [null, null], 'right beside it the thing takes over');
});

test('it is never a run of notes, and another find starts afresh', () => {
  const call = createCall(), fast = walk(call, [15, 13, 11, 9, 7, 5, 3], {every: .3}).filter(Boolean);
  assert.ok(fast.length >= 2 && fast.length <= 3, `at a run the notes keep apart (${fast.length})`);
  assert.equal(walk(call, [15], {thing: bell, from: 30})[0].first, true);
});

test('the notes come from the side it lies on', () => {
  const at = side => createCall()(shell, 10, side, 5);
  assert.deepEqual([0, 1.5, -1.5, 3].map(side => at(side).where), ['ahead', 'on your left', 'on your right', 'behind you']);
  assert.ok(at(1.5).pan < -.6 && at(-1.5).pan > .6 && Math.abs(at(0).pan) < .01);
});
