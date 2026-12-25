// What a frame may cost, held as counts: texture reads per pixel, instances and vertices handed to the graphics
// processor. They do not depend on the machine that runs them.
import assert from 'node:assert/strict';
import test from 'node:test';
import {DataTexture,MeshStandardMaterial,PlaneGeometry,RedFormat,ShaderLib} from '../ocean-refined/vendor/three.module.min.js';
import {stylize} from '../ocean-refined/ocean-look.js';
import {createSeabed} from '../ocean-refined/seabed-surface.js';
import {waterFragment} from '../ocean-refined/shaders.js';

// A material's own source once its hooks have run. The renderer's chunks stay unresolved, so only the reads added here count.
function compiled(material) {
  const shader = {uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader};
  material.onBeforeCompile(shader);
  return shader;
}
const reads = source => (source.match(/\btexture2D\(/g) || []).length;
const contacts = () => new DataTexture(new Uint8Array(4), 2, 2, RedFormat);

test('The settled colour of the seabed is drawn once, ahead of its first draw', () => {
  const sand = createSeabed(new PlaneGeometry(4, 4).rotateX(-Math.PI / 2), contacts(), {economy: true});
  const shader = compiled(sand.material);
  assert.ok(reads(shader.fragmentShader) <= 6, `${reads(shader.fragmentShader)} texture reads a pixel`);
  const drawn = [], before = {name: 'the frame'};
  let target = before;
  const renderer = {getRenderTarget: () => target, setRenderTarget(next) { target = next; }, render(mesh) { drawn.push([target.texture, mesh.material.uniforms.uMap.value]); }};
  sand.onBeforeRender(renderer);
  assert.deepEqual(drawn.map(([, map]) => map), [0, 1, 2]);
  assert.deepEqual(drawn.map(([texture]) => texture), [shader.uniforms.uSandBed.value, shader.uniforms.uSandField.value, shader.uniforms.uSandGrit.value]);
  assert.equal(target, before, 'the frame goes on into the target it was being drawn into');
  sand.onBeforeRender(renderer);
  assert.equal(drawn.length, 3, 'the maps are drawn once');
  assert.equal(sand.children.length, 0);
});

test('A lit surface under the water takes three texture reads a pixel, coral as well', () => {
  for (const options of [{}, {coral: true, glow: true}, {characterFill: null, glow: 'flat', glowColor: null}]) {
    const {fragmentShader} = compiled(stylize(new MeshStandardMaterial({roughness: .8}), options));
    assert.ok(reads(fragmentShader) <= 3, `${reads(fragmentShader)} texture reads a pixel with ${JSON.stringify(options)}`);
  }
});

// The lines of a shader that a program with these defines keeps. Only #if(n)def blocks, which is all the water has.
function variant(source, ...defines) {
  const open = [];
  return source.split('\n').filter(line => {
    const [, word, name] = line.match(/^\s*#(ifdef|ifndef|else|endif)\b\s*(\w*)/) || [];
    if (word === 'ifdef' || word === 'ifndef') open.push(defines.includes(name) === (word === 'ifdef'));
    else if (word === 'else') open.push(!open.pop());
    else if (word === 'endif') open.pop();
    return !word && !open.includes(false);
  }).join('\n');
}

test('Each face of the water has a program that reads only what that face shows', () => {
  const read = source => source.slice(source.indexOf('void main')).match(/\b(texture2D|textureLod|valueNoise|skyBase)\(/g).length;
  const top = variant(waterFragment), under = variant(waterFragment, 'WATER_UNDER');
  assert.ok(!top.includes('oceanBackdrop(-view') && !under.includes('uSeaMirror,'), 'neither carries the other face');
  // By day four of the six: the last two are the plankton of the night.
  assert.ok(read(top) <= 6, `${read(top)} reads from above`);
  assert.ok(read(under) <= 6, `${read(under)} reads from below`);
});
