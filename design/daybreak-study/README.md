# Daybreak studies

Three review-only variants of Daybreak from PR #80, with one comparison page at
`/design-lab/daybreak-study/`. The original Design Lab, entry points, sitemap,
and interactive ocean are unchanged.

| Direction | Approach |
|---|---|
| Stillwater | Daybreak's original waterfront feeling; two illustrated client cases sit above a separate independent-work shelf. |
| Shoreline | A framed ocean and a compact project index; easier to scan quickly, and gives the WattMana comparison a large dedicated area. |
| Blue Hour | A deliberate dark palette with the original night water, a flagship Rae case, and a lean closing section. |

The six case studies use the same underlying content as the original portfolio.
WattMana reuses Directory's exact two shots of the home and My Use screens. The
Experience section keeps the three concise role summaries rather than adding a
second résumé. Each variant uses direct email and links instead of a generic
“Get in touch” footer.

## Motion

The viewport first paints the same responsive still from the ocean world.
A small 2D canvas gently displaces strips of its visible water, while the sky
and headings remain steady. No video, 3D engine or animation library loads.
The script reads the user's reduced-motion preference live, pauses off-screen
and in background tabs, and offers a keyboard-operable pause button. Without
JavaScript or canvas support the hero remains legible and static.

## Review locally

```sh
npm ci
npm run build
node tools/test-daybreak-study.mjs
```

Install Playwright Chromium before the browser test, or set
`PLAYWRIGHT_CHROMIUM_PATH` to a compatible system Chromium. Chromium sandboxing
stays enabled. The browser test writes disposable screenshots under
`.ci-reports/daybreak-study/`. The small chooser covers are real desktop captures.

