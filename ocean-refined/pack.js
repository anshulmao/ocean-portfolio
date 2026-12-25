import { responseBytes } from './assets.js';

// Several files in one, so a page asks for them once. A pack is the length of its JSON header (four bytes), the header, and
// the data the header points into with [offset, length] pairs. tools/pack-assets.mjs writes them for the published build;
// the source tree has none, and what reads a pack there reads the separate files instead.

/** header: the pack's own; bytes: a view of one part; file, json: a file of the pack, by the name it had. */
export function openPack(buffer) {
  const size = new DataView(buffer).getUint32(0, true), header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)));
  const bytes = ([offset, length]) => new Uint8Array(buffer, 4 + size + offset, length);
  const part = name => { const at = header.files?.[name]; if (!at) throw Error(`${name} is not in the pack`); return bytes(at); };
  return { header, bytes, file: name => part(name).slice().buffer, json: name => JSON.parse(new TextDecoder().decode(part(name))) };
}

/** The gzipped copy beside a pack is asked for first (zipped); a browser that cannot inflate it takes the plain one, and so does a download that failed. */
export async function fetchPack(url, { zipped = false } = {}) {
  const ask = async gz => { const response = await fetch(gz ? url + '.gz' : url); if (!response.ok) throw Error(`${url}: ${response.status}`); return openPack(await responseBytes(response, gz)); };
  if (zipped && typeof DecompressionStream === 'function') try { return await ask(true); } catch {}
  return ask(false);
}
