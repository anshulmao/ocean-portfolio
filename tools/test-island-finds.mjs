// How the islands answer the visitor, without a browser: node --test tools/test-island-finds.mjs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCall, reach} from '../ocean-refined/shore-glint.js';
import {entries, progress, recovered, trail} from '../ocean-refined/island-journal.js';
import {fade, flight, lanterns, life} from '../ocean-refined/shore-lanterns.js';
import {makeSailingState, overTheBow} from '../ocean-refined/lagoon-sailing.js';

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

test('the journal names what is found and only hints at the rest', () => {
  recovered.clear();
  const all = trail.filter(item => item.isle === 0), [first, ...rest] = all, text = () => JSON.stringify(entries(0));
  assert.equal(progress(0), 'Four things to find');
  assert.ok(all.every(item => !text().includes(item.name)), 'nothing is named before it is found');
  assert.ok(trail.every(item => entries(item.isle).every(({where}) => where !== item.hint)), 'where it lies is not told either');
  recovered.add(first.name);
  assert.equal(progress(0), 'One of four found');
  assert.ok(text().includes(first.name) && rest.every(item => !text().includes(item.name)));
  assert.ok(entries(0).every(({where}) => where.length > 8), 'everything has a place or a hint');
  for (const item of rest) recovered.add(item.name);
  assert.equal(progress(0), 'All four found');
  assert.equal(progress(1), 'Three things to find');
  recovered.clear();
});

test('a lantern for each find rises, leaves and is gone; with reduced motion they hang still', () => {
  assert.equal(lanterns, trail.length);
  for (let i = 0; i < lanterns; i++) {
    const heights = [i * .6, 6, 12, 24, life].map(t => flight(i, t, false).up);
    assert.ok(heights.every((up, n) => !n || up >= heights[n - 1]) && heights.at(-1) > 25, `lantern ${i} rises`);
    assert.ok(flight(i, 0, false).ahead > 5, 'they start in front of the visitor');
    assert.deepEqual(flight(i, 3, true), flight(i, 30, true), 'reduced motion holds them still');
    assert.ok(flight(i, 3, true).up < 8, 'and within the view');
  }
  assert.equal(new Set(Array.from({length: lanterns}, (_, i) => flight(i, 0, false).side.toFixed(2))).size, lanterns, 'side by side, not in each other');
  assert.deepEqual([fade(2, false), fade(life, false), fade(0, true), fade(5, true), fade(life, true)], [1, 0, 0, 1, 0]);
});

test('the helm names the island over the bow, and open water otherwise', () => {
  const boat = {...makeSailingState(), x: 0, z: 0, yaw: 0}, places = [{x: 0, z: 140}, {x: 10, z: -212}];
  assert.equal(overTheBow(boat, places).index, 0);
  assert.equal(overTheBow(boat, places).metres % 10, 0, 'by tens from afar');
  boat.yaw = Math.PI;
  assert.equal(overTheBow(boat, places).index, 1, 'the other way round, the other island');
  boat.yaw = Math.PI / 2;
  assert.equal(overTheBow(boat, places), null, 'neither is ahead');
  Object.assign(boat, {yaw: 0, z: 128});
  assert.ok(overTheBow(boat, places).metres < 13, 'to the metre close in');
});
