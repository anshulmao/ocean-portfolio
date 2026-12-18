// Writes the model set to assets/models/user-sets/sets/: creature-set/ holds one rigged, animated GLB per animal with its painted
// skin, coral-set/ one still GLB per coral colony, each folder with a manifest of names, sizes, bones and clips. The
// models are made in code (creature-kit.js, creature-species.js, coral-varieties.js); these files are their export
// for a 3D editor or another engine. Run it again after changing a species.
//   node tools/export-creature-set.mjs        (from ocean-refined/)
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { texturePNG } from './texture-png.mjs';

// The exporter works through browser pieces Node does not have: FileReader to read its own buffers back, and a 2D
// canvas to turn a skin texture into PNG. These stand-ins do exactly what it asks of them and no more.
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then(buffer => { this.result = buffer; this.onloadend?.(); }); }
};
globalThis.ImageData ??= class { constructor(data, width, height) { Object.assign(this, { data, width, height }); } };
globalThis.OffscreenCanvas ??= class {
  constructor(width, height) { this.width = width; this.height = height; }
  getContext() { return { translate() {}, scale() {}, putImageData: image => { this.image = image; } }; }
  async convertToBlob() { return new Blob([texturePNG(this.width, this.height, this.image.data)], { type: 'image/png' }); }
};
const { creatureGLB, creatureFacts, creatureIds, coralGLB, coralFacts, coralIds } = await import('../creature-export.js');

// The site build exports the live recipes into its own output directory,
// leaving the checked-in editor files untouched.
const destination = process.argv[2] === '--creatures-out' ? process.argv[3] : null;
const models = destination || join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'models', 'user-sets', 'sets');
const license = 'Made in code for this project; no third-party assets';
async function write(folder, key, ids, glb, facts, header) {
  const out = join(models, folder), manifest = { ...header, license, [key]: [] }; mkdirSync(out, { recursive: true });
  for (const id of ids) {
    const fact = facts(id), buffer = Buffer.from(await glb(id));
    writeFileSync(join(out, `${fact.id}.glb`), buffer); manifest[key].push({ ...fact, file: `${fact.id}.glb`, bytes: buffer.length });
  }
  writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 1)}\n`);
  console.log(`${folder}: ${ids.length} models, ${(manifest[key].reduce((sum, item) => sum + item.bytes, 0) / 1024).toFixed(0)} KB`);
}
const scale = 'Sized for the site: small reef fish match the schooling fish already in the scene, larger animals keep their order with the gaps squeezed (creature-species.js, siteLength). Real lengths are given alongside.';
await write('creature-set', 'creatures', creatureIds(), creatureGLB, creatureFacts, { faceted: true, units: 'metres', forward: '+Z', up: '+Y', scale });
if (!destination) await write('coral-set', 'corals', coralIds(), coralGLB, coralFacts, { units: 'metres', up: '+Y', base: 'y = 0', scale });
