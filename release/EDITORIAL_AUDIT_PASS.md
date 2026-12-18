# Ocean editorial audit pass

Baseline: `a0bdc6e`. This change treats reading and diving as separate choices. The home page serves the reading experience at every screen size, with Anshul’s first-person introduction followed by direct links to two flagship stories, résumé and an optional ocean entrance. The sea preview has one quiet CSS animation, respects reduced-motion and never delays the text or image. The ocean still offers the normal guided dive and free exploration; old Highlights bookmarks resolve to the regular guide. Existing reef hash links still use the ocean route. Case leads precede the images and preserve the original claim wording and measurement caveats. The comparison diagrams are reconstructions of known workflow changes, not client data or screenshots.

Portfolio photos and screenshots are generated as bounded, content-hashed WebP renditions at build time. The page reserves display space, allows the browser to select a size, loads the lead image promptly, and defers lower cards and galleries. Original images remain available when a reader opens them. Flat PNGs that are already smaller stay in their original format.

The ocean starts in reduced motion when the OS requests it and no explicit setting exists. The delayed analytics buffer stays capped at 20 and reserves capacity for real actions. Repeat pre-SDK scroll/section milestones are compacted. Do not infer applications or emails sent from clicks.

## Verify locally

- `npm run lint && npm test && npm run test:build`: lint, services, unit and built links/images/analytics checks.
- `npm run test:editorial`: exact build; no-JS home and case at five sizes, preserved first-screen proofs, case image ordering, scripted delay before analytics readiness, OS reduced motion with explicit overrides and change events. Browser network is local only.
- `npm run test:tour` and `npm run smoke`: the normal guided dive and ocean entry, including the legacy Highlights bookmark.
- To repeat the network test, use `BASELINE_DIST=/path/to/exact/baseline/dist EDITORIAL_BENCH_ONLY=1 npm run test:editorial` after building the new output. For each route/layout, take three fresh Chromium runs per build: 100 ms latency, 160 kB/s down, 80 kB/s up, no HTTP cache and no outside traffic. Compare median lead asset response-end and image response bodies observed at lead-image decode, not LCP, field speed or physical-device FPS.

| Layout and route | Image bodies by lead-image decode | Lead image response end |
| --- | ---: | ---: |
| 390 px, DPR 2, profile | 793,912 → 110,556 B | 1.631 → 1.003 s |
| 1440 px, DPR 1, profile | 793,912 → 109,058 B | 1.639 → 0.958 s |
| 390 px, DPR 2, Rae | 469,375 → 14,808 B | 3.984 → 0.759 s |
| 1440 px, DPR 1, Rae | 469,375 → 14,808 B | 4.075 → 0.780 s |

These are local throttled medians against the pre-#71 deployment, so do not add them to #71’s earlier reading-page byte savings.

## Integrate separately

This change is not a replacement for the #71 renderer/performance work or #72 shore control work. Review the final combined preview. On physical iPhone Safari, slower Android Chrome and integrated-GPU desktop, check ordinary reading, keyboard or touch input, cold ocean → controllable surface, immediate Dive → controllable reef, and stable frame delivery once settled. Include portrait and landscape, reduced motion, resume/cancel/return links, and unchanged distant landmarks. Use observed hardware baselines before setting numeric gates. The scene scheduler and larger command-registry extraction, field notes and a shareable work postcard remain separate work.
