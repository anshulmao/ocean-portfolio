# Four static portfolio directions

An additive, noindex design lab at `/design-lab/`. Nothing replaces `/profile.html`, `/`, the current projects or the interactive ocean. No existing PR is stacked or modified. Pick a direction before promoting anything.

## Explore

- **Folio:** warm editorial publication, Fraunces serif, staggered two-column projects. Recommended balance of personality and readable evidence.
- **Signal:** cobalt/acid-yellow poster system, Syne display type, oversized numbers and split project panels. Most assertive.
- **Pelagic:** dark cinematic chapters, mint/lilac light, centered introduction and alternating full-width scenes. Closest to the ocean, without its 3D payload.
- **Workbench:** pinned navigation, drafting grid, Martian Mono and structured project files. Most efficient to scan.

Each includes six fully navigable case studies generated from `PORTFOLIO_CONTENT`, plus about, experience, direct contact and résumé links. Facts and qualifications come from the canonical content, not invented project results. The existing portrait and project media are reused; missing OpenClaw media is an explicitly illustrative process diagram.

## Design process

Used the installed UI/UX Pro Max searches for editorial, brutalist, cinematic and technical typography systems. Used Extract Taste's code-first token discipline to separate composition, type, surface, motion and interactions. No external reference site was supplied or copied.

The exploration considered additional directions: a cream minimal gallery, a monochrome Swiss résumé, a neon dashboard, a scrapbook, a horizontal film strip, and a terminal. These were set aside because they overlapped too much with the selected directions or made navigation/reading less natural. The chosen four vary structure and content rhythm, not just color.

## Accessibility and performance

- Real HTML navigation and case content work without JavaScript.
- Keyboard skip link, visible focus, semantic headings, labeled links, image dimensions and descriptive alt text.
- OS reduced motion wins over page motion. An explicit Pause motion control also disables decorative animation and smooth scrolling.
- Local fonts with `font-display: swap`; responsive WebP images, eager portrait, lazy below-fold media.
- No WebGL, new analytics, visitor data collection or external runtime resources.
- New fonts (Fraunces and Syne) include SIL Open Font License files. Existing Outfit and Martian assets retain their repository licenses.

## Reproduce verification

```
npm ci
npm run lint
npm test
npm run test:build
npm run build
node tools/test-four-directions.mjs
```

The browser script expects Playwright Chromium installed. Optionally supply `PLAYWRIGHT_CHROMIUM_PATH` for an existing sandbox-capable Chromium. It does not disable the browser sandbox. Tests cover 320, 390, 768, 1024, 1440 and 1920px, chooser → homepage → case → return, all six case pages per design, keyboard skip, pause/resume, live reduced-motion, no-JS reading and all 29 pages' internal links/assets.

Desktop and mobile screenshots are generated in `.ci-reports/four-directions/`. Browser emulation is not a physical-device test. No winner is selected automatically and no live site replacement is part of this PR.
