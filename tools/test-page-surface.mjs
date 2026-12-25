import test from 'node:test';
import assert from 'node:assert/strict';
import { SECTIONS, courseAt, downAt, pageToSea, parsePlace, pixelsAt, recall, remember, seaToPage, sectionAt } from '../ocean-refined/page-surface.js';
import { LANDMARKS } from '../ocean-refined/reef.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

test('a place on the page and the place under it are the same place', () => {
  for (const [across, down] of [[0, 0], [.5, .5], [.23, .81], [1, 1]]) { const back = seaToPage(...pageToSea(across, down)); near(back[0], across); near(back[1], down); }
});
test('the sections run the whole page, and each lies over its own site', () => {
  assert.equal(SECTIONS[0].from, 0); assert.equal(SECTIONS.at(-1).to, 1);
  for (let i = 1; i < SECTIONS.length; i++) assert.equal(SECTIONS[i].from, SECTIONS[i - 1].to);
  for (const id of ['about', 'projects', 'experience']) {
    const [x, , z] = LANDMARKS.find(mark => mark.id === id).position, [across, down] = seaToPage(x, z);
    assert.equal(sectionAt(down).id, id); assert.ok(across > 0 && across < 1); near(courseAt(down), across);
  }
});
test('a laid-out page and the page on the sea run in step', () => {
  const tops = [0, 900, 1700, 5200, 6900, 7600];
  for (const y of [0, 450, 900, 3000, 6899, 7600]) near(pixelsAt(tops, downAt(tops, y)), y);
  assert.equal(downAt(tops, -50), 0); assert.equal(downAt(tops, 9999), 1);
});
test('only a whole place is remembered as one, and blocked storage is no error', () => {
  assert.deepEqual(parsePlace('reading', '[0.1,0.3,5]'), [.1, .3, 5]);
  for (const bad of [null, '', '{}', '[1,2]', '[1,"2",3]', '[1,null,3]', '[1,2,3,4]']) assert.equal(parsePlace('reading', bad), null);
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('blocked'); } });
  try { assert.equal(recall('diving'), null); assert.doesNotThrow(() => remember('diving', [.1, .2, 3])); }
  finally { if (before) Object.defineProperty(globalThis, 'localStorage', before); else delete globalThis.localStorage; }
});
