# Personal homepage refresh

## Scope

Built on main `feeb7cf5f34c281b8d7339c132a102845817292f`. This draft changes the static introduction and shared reading-page wordmark, not the ocean engine, project content, project order, or database.

- “Hi, I’m Anshul.” is the main heading, paired with the existing authentic `anshul-portrait.jpg` from About. The portrait uses responsive WebP, explicit dimensions, eager loading and high fetch priority.
- The boxed `a.` monogram and “Forward deployed AI” subtitle become a simple name / Product & AI wordmark.
- Rae and Rae Engage remain native case-study links with their original evidence and analytics hooks, now with small existing product images. No case-study text or metrics changed.
- The depth gauge gets a real 128px side lane from 1440px upward. Below that width it stays hidden instead of floating over content.
- The ocean invitation uses existing day/night scene art. A small, optional CSS preview cycles only after Play; Stop returns to daylight. It pauses offscreen and in hidden tabs. OS or saved reduced-motion preferences replace the cycle with an instant day/night switch. No extra WebGL scene or creature assets are fetched.
- Existing Enter the ocean, free-dive and regular guided-dive entry points remain intact. No quick-dive mode was added.

## Verification

Passed locally in Chromium 158 on Linux:

- `npm run lint`
- `npm test`: 10 service tests and 52 unit tests
- `npm run test:build`: clean/stale-output checks; 13 static pages, 520 local links, 88 images, all 44 model gzip copies exact
- `npm run test:homepage`: 320×568, 390×844, 768×1024, 844×390, 1024×768, 1280×800, 1366×768, 1440×900 and 1920×1080; no horizontal overflow or title/photo overlap; depth gutter; section order; normal links; no eager world loads; keyboard Play/Stop or day/night; hidden/offscreen pause; OS and saved reduced motion; runtime preference changes; blocked storage
- `npm run test:editorial`: no-JavaScript layouts, proof links, original case-study ordering, finite ambient opt-outs, fast-scroll résumé/contact capture, separate header/bottom case attribution, world motion preferences and overrides
- `npm run smoke`: all project pages; all ocean portfolio entrances; free dive; existing short-dive bookmark routes to the regular guided dive

Screenshots inspected at phone and desktop sizes. The existing 384px WebP portrait is about 23KB. This is an image-priority and layout check, not a claim of a measured production speedup.

## Limits and review

Physical phones, Safari and Firefox have not been tested. The mini-ocean is a lightweight animated preview using the existing scene art, not a second live 3D simulation. Cloud environment has no accessible laptop-only design-skill installation; this follows the repository's current visual guidance. No database migration, production deploy, merge or automatic merge is part of this draft. A short Capture recording is linked from the PR separately so media does not enter the application branch.
