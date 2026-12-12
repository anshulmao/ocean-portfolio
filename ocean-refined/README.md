# ocean-refined

The source of the 3D ocean: plain ES modules and CSS, loaded directly by `index.html`. `npm run build` at the repository root bundles it into `dist/` (see the root README). There is no framework.

Run `npm run dev` from the repository root and open http://127.0.0.1:4190/ocean-refined/.

## Where things live

- `portfolio-content.js`: every word of portfolio copy. The reading pages and the in-ocean sheet both render from it.
- `world.js`: renderer, scene, transitions between surface and dive. `exploration.js`: swimming and camera input.
- `reef.js`, `marine-life.js`, `model-scene.js`, `sky-system.js`, `ocean-look.js`: terrain and coral, fish schools, imported models, sky, shared stylised shading.
- `guided-dive.js`: the guided tour. `archive.js`: the portfolio sheet opened underwater.
- `ambient-audio.js`: sound. `analytics.js`: PostHog, on by default, off with Do Not Track or Global Privacy Control.
- `assets/`: models, textures, audio and their credits.
- `asset-review.html`, `creature-studio.html`, `pack-viewer.html`, `ui-gallery.html`, `world-viewer.html`: local editing tools. The build does not ship them.

## Checks

Current checks are the npm scripts in the root `package.json`; `release/TESTING.md` says what each one protects. The other markdown files in this folder are dated working notes from October and November 2026 and describe earlier versions.
