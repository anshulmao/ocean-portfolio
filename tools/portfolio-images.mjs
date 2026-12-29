// Build-only. Every original stays available for the opening/zoom link and browsers without WebP.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import sharp from 'sharp';

export const SURFACE_MEDIA = {
  'surface-day': {src: './assets/portfolio/surface-day.jpg', width: 720, height: 840, alt: 'The ocean surface in my interactive portfolio', kind: 'scene'},
  'surface-night': {src: './assets/portfolio/surface-night.jpg', width: 720, height: 840, alt: 'The ocean surface in my interactive portfolio at night', kind: 'scene'},
};
const folder = 'assets/portfolio/responsive';
const widths = [384, 640, 960, 1440];

export async function preparePortfolioImages({source, out, media}) {
  await fs.mkdir(path.join(out, folder), {recursive: true});
  const variants = new Map();
  // Bounded and deduplicated: WattMana uses the same file as a cover and a screenshot.
  for (const asset of Object.values(media)) {
    if (variants.has(asset.src)) continue;
    if (!/^\.\/assets\/portfolio\/[\w./-]+\.(png|jpe?g|webp)$/i.test(asset.src) || asset.src.includes('..')) throw Error('Invalid portfolio image: ' + asset.src);
    const original = await fs.readFile(path.join(source, asset.src));
    const image = sharp(original, {failOn: 'error'});
    const {width} = await image.metadata();
    const candidates = [...new Set(widths.map(size => Math.min(size, width)))], encodings = [];
    for (const size of candidates) {
      // Preserve clarity on screenshots and résumé text, with no destructive change to the original.
      const quality = asset.kind === 'product' || asset.kind === 'document' ? 83 : 78;
      const bytes = await image.clone().resize({width: size, withoutEnlargement: true}).webp({quality, effort: 5, smartSubsample: true}).toBuffer();
      if (bytes.length >= original.length) continue;
      const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
      const name = path.basename(asset.src, path.extname(asset.src)) + '-' + size + '-' + hash + '.webp';
      encodings.push({name, width: size, bytes});
    }
    // Some flat PNGs are already smaller than a readable WebP. Keep the original, not
    // a 384px-only source that would be stretched at desktop or high pixel densities.
    if ((encodings.at(-1)?.width ?? 0) < Math.min(width, 640)) encodings.length = 0;
    variants.set(asset.src, await Promise.all(encodings.map(async ({name, width, bytes}) => {
      await fs.writeFile(path.join(out, folder, name), bytes);
      return {src: './' + folder + '/' + name, width};
    })));
  }
  return Object.fromEntries(Object.entries(media).map(([key, asset]) => [key, {...asset, responsive: variants.get(asset.src)}]));
}
