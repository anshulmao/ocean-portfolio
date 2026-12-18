# Four ways to read the portfolio

Open `/design-lab/` on the draft deployment. Each preview is a capture of its real page. The 29 pages use noindex and the same first-party project records as the reading site. The default routes, interactive ocean and sitemap stay unchanged.

| Direction | Start here | Layout and type | Motion and small screens |
| --- | --- | --- | --- |
| [Directory](/design-lab/directory/) | Pick a project by name | Manrope throughout, a full-width name, then an index beside the relevant image | Focus or hover a row to change the preview. On a phone, expand it in place or open the case directly. |
| [Daybreak](/design-lab/daybreak/) | Follow Anshul from diving to product work | Instrument Serif for story headings and Manrope for reading. The opening uses the ocean’s own daylight scene. | The water moves slowly. The picture essays stack on phones and preserve the question next to each example. |
| [Pocket](/design-lab/pocket/) | Turn through the after-hours projects | Bricolage Grotesque and four original SVG illustrations in a deck, followed by professional work | The stack turns one card per click. The complete list remains available below the deck. |
| [Pulse](/design-lab/pulse/) | Inspect outcomes | Anton for numbers and titles, Manrope for labels and prose. Cases lead with outcomes where available. | Dots appear from the centre. Each measure has its own unit and starting value. The values and explanation remain available without motion. |

## Design review

The earlier options all began with the same greeting. We tried six compositions, including a poster strip and a stack of text links. The latter two offered less distinction from the index and card interaction. Taste’s written guidance on a single focal point, changing scale, matching pictures to a question, and keeping controls next to their effect guided the four selected layouts. No Taste scripts, templates, or runtime dependencies ship with this project.

The Directory opens on Rae Engage’s plan selection flow. Daybreak uses a portrait only where the personal story starts. Pocket uses drawings for navigation and actual product UI in the study. Pulse’s dots encode two values per measure, with no interpolated historical data. The 15 to 175 recovery is attributed to the wider product and adoption effort. The first-party screenshots in case studies link to the original files for inspection.

The four local Latin WOFF2 subsets are from Fontsource. The SIL Open Font License files sit alongside the fonts. No runtime font request leaves the site.

## Reproduce

Run from the repository root with Node and npm. The browser test expects Playwright Chromium. Set `PLAYWRIGHT_CHROMIUM_PATH` to select a compatible system Chromium with its sandbox enabled.

```sh
npm ci
npm run lint
npm test
npm run test:build
node tools/test-four-directions.mjs
```

The browser suite tests the chooser, four homes, case links and return anchors at 320, 390, 768, 1024, 1440 and 1920 CSS pixels. It also checks every case at 320, 390 and 1440, plus keyboard focus, individual interactions, pause and resume, live reduced motion, and reading without JavaScript. Inspect the captures in `.ci-reports/four-directions/`. For changes to the openings, refresh the four WebP files in `previews/` from 1440 × 900 reduced-motion screenshots.
