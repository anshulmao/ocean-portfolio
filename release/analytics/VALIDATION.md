# Validation · 18 December 2026

Local baseline `a0bdc6e1409b20982abe3edd3135461ffaedbad8`; remote main rechecked unchanged before handoff. No push, merge, deployment, migration or live submission by this worker.

## Automated checks

- `npm run lint`: passed.
- `npm test`: 10 service tests and 39 unit tests passed, including six new journey-state tests.
- `npm run build`: passed on exact final source; 395 output files. Existing baseline prepared-chart staleness warning remains; unrelated to instrumentation.
- `npm run test:build`: passed (13 pages, 513 internal links, 84 images, 44 exact gzipped fish-model copies).
- `PLAYWRIGHT_CHROMIUM_PATH=/tmp/chromium node tools/test-journey-browser.mjs`: passed on exact final build. All network calls are local file fulfillments, synthetic SDK/intake responses, or blocked.
  - 390×844 actual built profile to Rae case: session ordering/deduplication, allowlisted UTM carry-over, late SDK independence, visible-section measurement.
  - Required explicit Send; feedback text excluded from analytics; keyboard focus restored.
  - DNT, GPC and stored opt-out: zero events, previous pending state cleared, feedback remains available.
  - 320×568 retry: original text/idempotency ID preserved, edit creates new ID, Escape closes, no horizontal overflow.
  - Opt-out while SDK held: no replay of pending events.
  - 1280×900 actual built ocean/full-log modal: feedback entry, close returns to original log, finite checkpoint emitted once and coordinate payload discarded.
- `npm run test:services:browser`: passed with real SDK against mocked endpoints, existing failure/retry/contact opt-in/photo-sharing/opt-out cases intact.
- Screenshot review: 390px feedback and desktop full-log feedback inspected; heading scaled to 26px and link contrast corrected.

## Dashboard query checks

The live event taxonomy has **no journey_step yet**. Do not present synthetic validation values as visitor statistics or backfill them. All seven templates compiled and returned expected aggregates against synthetic constant rows in PostHog; no fixture was inserted. `node tools/journey-dashboard-fixtures.mjs` prints reproducible read-only fixture queries.

Fixture: two tab-sessions; both enter reading and a case, only one sees Projects; one clicks intent after its first case, the other clicks before; one opens/submits feedback and starts/completes full tour.

Expected/observed: telemetry 2 sessions/13 events; section Projects 1/2 (50%); first-case→first-intent 1/2 (50%); approved campaign 2 sessions/2 case sessions/2 intent sessions; full tour 1 start/1 terminal choice; reading feedback 1 open/1 save; ordered transition table shows entry→reading twice with no raw session ID output. Full live-property verification awaits authorized code deployment and real received events.

## Remaining integration/release gates

The concurrent editorial worker owns `early-analytics.js`. Keep their createEarlyAnalytics import/add/drain/clear wiring, AND these journey/feedback hooks in analytics.js. In particular, flush journey after legacy early.drain(), reset journey on opt-out before clearing the legacy queue, and keep feedback observation before the enabled guard. Resolve package test-list and build privacy-copy overlap additively. New journey outbox is deliberately independent, so adding these events does not consume legacy CTA capacity.

Not verified: integration with unpublished performance/controls branches, all guided-route behavior on real devices, physical iOS/Safari, live network delivery/deduplication, updated production privacy page or live Supabase ingestion. No changes to backend schema/permissions or retention policies. Parent owns dashboard updates and release decisions; private aggregate tiles should use actual native date filters in their source CTEs, not merely a dashboard label over hardcoded SQL.

## Separate PR #73 integration preflight (superseded base)

A separate worktree was made on exact published #73 head `913d07e1edc312b80b8e7eaae56184297d5bf379`; the original journey branch was not changed. Only `analytics.js` and the test-script list conflicted. Both were resolved additively: retain #73's priority-preserving early queue and the independent bounded journey outbox. Case entry now accepts both `/projects/rae/` and `/projects/rae/index.html`, matching real editorial links. Regression tests cover both existing résumé/contact intents after startup traffic, case entry, privacy/feedback and reading-first root.

Product direction subsequently changed: Quick/Highlights Dive is to be removed in revised #73, with regular Guided Dive kept. This preflight is **not the release base**; do not publish or deploy it. Final stacking/rebase requires the revised #73 head from the parent and another exact-output test. The finite historical tour-variant field may remain for interpretation but does not claim a shipped Highlights feature. No obsolete route tests are added by the journey work.

Two overlapping local build commands initially collided while deleting/recreating `dist`; no source regression was diagnosed from those ENOENT errors. Validation was rerun sequentially afterward.

Sequential preflight results on the preserved old #73 base: lint passed; 10 service tests +42 unit tests passed; build passed (445 files); build integrity passed (13 pages/517 internal links/84 images/44 exact compressed model copies); mocked canonical-origin browser checks passed at 320px/390px/1280px, including early résumé/contact preservation, actual `index.html#case-evidence` case entry, root staying reading-first, existing full-log feedback, privacy, retries and no raw note/coordinate leakage. No new route claim is inferred from this superseded-base test.

## Revised #73 integration release candidate

The patch was reapplied cleanly in a new isolated tree on revised #73 candidate `57c18bc8db4b36dbf6055981680cee5680a07d9a` (base tree `29227302a2b2644fdf70fac21f02ddfaabefe078`). The first standalone and prior preflight branches were left untouched. Before publishing, verify the actual remote #73 head has this exact base tree, then stack on its actual SHA.

On this build: lint, 10 service tests, 42 unit tests, build (444 files), and integrity (13 pages, 516 links, 84 images, 44 exact compressed models) passed. All nine mocked journey browser checks passed, including 320px retry, 390px reading and full-log feedback, 1280px full-log feedback, privacy signals, delayed SDK, actual `index.html` case entry, and the unchanged reading-first root. Both full-log modal screenshots were visually inspected. The accepted LinkedIn/profile and email/Rae campaign URLs generated as documented, and a recipient-like tag was rejected.

The revised editorial regression confirms the intro before evidence, both case links, finite ambient motion that stops when hidden and honors OS/stored preferences, and fast-scroll résumé/contact events surviving the delayed SDK. The guarded routing smoke confirms the free entrance still enters free dive, and the obsolete `#highlights` bookmark maps to the regular Guided Dive `#tour` without a short-dive dialog. All browser QA blocked external services or used mocks; no production tracking, feedback intake, schema writes or deployments were attempted.
