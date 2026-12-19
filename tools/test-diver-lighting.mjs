import assert from 'node:assert/strict';
import {test} from 'node:test';
import {surfaceDiverLighting} from '../ocean-refined/diver-lighting.js';

const sample = (alignment, night=0, immersion=0) => {
  const color={setRGB(r,g,b){this.r=r;this.g=g;this.b=b;}};
  return {value:surfaceDiverLighting(alignment,night,immersion,color),color};
};

test('surface fill rescues backlighting without flattening the key light',()=>{
  const front=sample(1), middle=sample(0), back=sample(-1);
  assert.ok(front.value < middle.value && middle.value < back.value);
  assert.ok(back.value <= .55);
  assert.ok(front.color.r > front.color.b);
});
test('the diver stays visible at night without losing the cooler palette',()=>{
  const front=sample(1,1), back=sample(-1,1);
  assert.ok(front.value > sample(1).value);
  assert.ok(back.color.b > back.color.r);
  assert.ok(back.value <= .55);
});
test('the portrait fill fades away below the surface',()=>{
  assert.ok(sample(-1,0,.3).value < sample(-1).value);
  assert.equal(sample(-1,1,1).value,0);
  assert.equal(sample(1,0,.55).value,0);
});
