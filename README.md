# Ocean portfolio

Live site: https://anshul-portfolio-rho.vercel.app/

The full source of Anshul’s browser-based Three.js portfolio, including the ocean world, 44 exported creature models (see the build checks for the current count), with encounters and reef behaviour, schooling fish, coral habitats, astronomical sky, first/third-person diving, map, dive instruments and portfolio archive. The hosted site is public.

## Run and edit

Requirements: Node.js 22+ and Python 3.10+.

- `npm run dev` serves the editing source at http://127.0.0.1:4190/ocean-refined/. Use another port if 4190 is occupied: `python serve.py --port 4191`.
- `ocean-refined/ui-gallery.html` reviews UI separately.
- `ocean-refined/world-viewer.html` explores and exports the world.
- `ocean-refined/pack-viewer.html` inspects model packs and rigs.
- `ocean-refined/creature-studio.html` shows the creature and coral set at site scale with every clip, and downloads each model. `npm run export:creatures` rebuilds the set's GLBs from `creature-species.js`; `ocean-refined/user-creature-routes.js` holds the encounter, resident and school settings.
- `ocean-refined/ambient-audio.js` is the sound: synthesised in the browser, with real recordings for the breathing, sea bed, dolphins, whales and thunder. `npm run prepare:audio` (needs ffmpeg) cuts `ocean-refined/assets/audio/source/` into the clips that ship; sources and licence are in `ocean-refined/assets/audio/CREDITS.md`.
- `ocean-refined/portfolio-content.js` contains the portfolio text. Editor-only introduction drafts are excluded by the production build.
- `ocean-refined/ui-system.css` owns the shared typography, surfaces, controls and motion finish for the world UI and reading pages. See `release/UI_SYSTEM.md` for the design decisions and `npm run test:ui` for responsive, contrast, keyboard and motion coverage.
- Model sources, rigs, textures and prepared caches are in `ocean-refined/assets/`. Creator and licence metadata are preserved alongside the models.

## Build the public site

The Daybreak FAQ loads its beUI components near the viewport. Its Vercel function streams answers from OpenRouter using only [`z-ai/glm-5.3:free`](https://openrouter.ai/z-ai/glm-5.3:free), pinned to the published `decart/fp4` free endpoint. The endpoint was in OpenRouter’s [ZDR registry](https://openrouter.ai/api/v1/endpoints/zdr) on 25 December 2026. Requests require zero data retention, deny provider data collection, set zero price limits for input, output and requests, and disable routing fallback; if the free endpoint is unavailable, the FAQ fails closed with public portfolio links. Configure `OPENROUTER_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `FAQ_EXPERIENCE_CONTEXT` as server environment variables. Set `FAQ_EXPERIENCE_CONTEXT` to the Markdown notes approved for portfolio answers. Apply the `portfolio_faq_questions` migration to the portfolio Supabase project. View questions, answers, status, ratings and available usage in that table. Optionally set `SUPABASE_URL` for a separate test project, `FAQ_VISITOR_DAILY_LIMIT` (default 12) or `FAQ_DAILY_LIMIT` (default 100). Use a dedicated OpenRouter key with a credit limit for the public FAQ.

Run `npm run build`. It creates `dist/` with the exact launch structure: Daybreak, the static portfolio, at `/`; the playable Ocean at `/ocean.html`; and case studies under `/projects/<slug>/`. The résumé, privacy page and sitemap also ship. Old `/profile.html` and Daybreak design-lab links still reach the equivalent content. Review the Daybreak homepage at the root (`/`) of the pull request’s Vercel preview. It excludes editing studios, tests, captures, copy variants and unused model backups. `dist/` is generated and deliberately not committed.

The build uses Node’s built-in modules and copies the pinned PostHog browser SDK from npm. Production deploys from `main` through Vercel's git integration, which builds with the included `vercel.json`: framework Other, build `npm run build`, output `dist`.

Direct upload is the fallback when the git integration cannot be used: authenticate with Vercel and link to the existing `anshul-portfolio` project in `anshulmaos-projects`. Run `npm run build`, `npm run prepare:deploy`, then `vercel deploy --prebuilt --prod --scope team_QxXq7z7TZDEkoke6wCrExIrB`. Inspect the linked project before deploying. Do not commit `.env*` or `.vercel/`.

After deploying, run `npm run smoke -- https://anshul-portfolio-rho.vercel.app/` and update `release/live-site.json` only once it passes; if it fails, roll back to the previous deployment recorded there. `release/live-site.json` records the production deployment and previous deployment for rollback. It was last updated on 26 October 2026 and does not follow deployments made by the git integration; Vercel's deployment list is the current record. Git push alone does not establish that Vercel has deployed a new revision; verify hosting separately.

## Checks and limitations

Every pull request runs `.github/workflows/ci.yml`: build integrity, services and unit tests, browser smoke and submission privacy checks, three independent layout profiles, and the quick reef audit. Run the fast checks with `npm run check`; run layout with `npm run test:layout` and reef with `npm run audit:reef -- --quick`. `test:build` performs its own clean build, so it needs no preceding build command. Browser scripts use Playwright's Chromium (`npx playwright install chromium`); set `PLAYWRIGHT_CHROMIUM_PATH` or `PLAYWRIGHT_CHANNEL=chrome` to use another browser. See [the test audit and suite inventory](release/TESTING.md) for what each check protects, historical scripts, and remaining gaps.

The original live launch passed Chrome desktop/mobile viewport checks, map, portfolio panels and résumé download. The current build checks require every declared creature model to ship exactly once; they report the count rather than relying on old release tallies. Physical-device performance remains unmeasured. Browser tests use Playwright: install development dependencies and Chromium (`npm install`, `npx playwright install chromium`), then use the test scripts in package.json. With `npm run dev` running, `npm run test:profile` checks the diver profile and two-stage Escape flow, and `npm run test:surface` checks the eased evening camera orbit, Back framing, and ten-second idle return. Hold M or Caps Lock underwater to expand the reef map temporarily. Older tests may describe historical UI; consult the latest tests and refinement notes under `ocean-refined/`.

Depth readings are calibrated to 0–40 m; geometry and movement distances retain the original world scale. Safety-stop feedback is sent privately to Supabase; name and email are included only when entered. Photos download locally and can be separately shared from Settings. PostHog analytics runs on both the ocean and the reading pages: on by default, turned off in Settings, the reading-page footer or the privacy page, and never on for a browser that sends Do Not Track or Global Privacy Control. See [backend setup](release/BACKEND_SETUP.md) for deployment state, limits, privacy choices and verification.

Original user-supplied Sets assets and older attributed landmark/ray models are both present. This repository does not relicense third-party assets; see their included credits and manifests. Some source-review notes describe earlier versions; the production build and current runtime code determine what is shipped.
