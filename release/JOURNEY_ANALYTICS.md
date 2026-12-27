# Journey insights · review before release

Target: anshulmao/ocean-portfolio, baseline `a0bdc6e`, PostHog project **688555**. Extend private dashboard **2444523** (Ocean Portfolio), preserving its eight existing tiles and Supabase notebook link. Nothing in this branch deploys a dashboard or sends test submissions.

## What changes for visitors

- A quiet **Share feedback** button at the bottom of reading pages and inside the full dive log. No popup, forced rating, timeout or automatic send. A required 1–5 rating and optional note use the existing private intake only after **Send feedback**. It works even with analytics off. No new contact field, form capture or joins to analytics.
- Existing detailed dive recap stays local. At the moment the log first recognizes the Helmet, Nautilus or Wreck, a separate event carries only its finite checkpoint ID. No positions, depths, species lists, photo contents or raw dive records enter journey analytics.
- Finite milestones include page/case entry, genuinely visible reading sections, coarse site visits, tour stages/end choices, résumé/contact clicks, photos/collectibles and explicit feedback. No session replay or new person identification.
- `tools/create-campaign-link.mjs` prints a canonical URL using approved labels only. Example: `node tools/create-campaign-link.mjs profile linkedin social job-search`. Pages: profile, ocean, rae, reengage. Sources: linkedin/portfolio/github/email/application/resume; media: portfolio/social/email/referral/application; campaigns: portfolio/job-search/rae-engage. Never put a recruiter's name, email or company contact into tags.

## Measurement contract

New event: `journey_step`, schema version 1. Its finite schema lives in `journey-schema.js`. A random UUID identifies one **tab-session**, resets after 30 minutes without active-page measurement or a measured action, and is never displayed in the dashboard. New sessions after returning from a background tab emit entry again. Cached pages reload the shared tab journal when restored so Back does not reuse old sequence numbers. Closed tabs lose the key. Browser tab duplication can clone sessionStorage: these are measured tab-sessions, not people or a perfect visitor count.

`sequence` orders the first observation of each `(stage, action, surface, tour variant)` in that session. Repeated clicks/tours do not imply more people. The ordered case-to-intent funnel compares first observed milestones only; an earlier intent click followed by a later case and another click will not be credited as a new conversion. At most 128 events/session; new events stop at the cap. The bounded sanitized outbox survives same-tab navigation while the SDK loads, and is separate from the existing 20-event startup queue. It is cleared on opt-out. This is at-most-once enqueue/send intent, not a network-delivery guarantee: a closed tab, blocked request, storage denial or lost request may omit data. A transport retry can duplicate received events; queries count unique session keys, not event counts, for coverage/conversion.

Existing SDK consent remains on by default with a persistent opt-out synchronized across open tabs and restored pages, and DNT/GPC respected. **Existing PostHog pseudonymous browser IDs/persistence are unchanged** to preserve historical traffic comparisons. Therefore this is privacy-conscious pseudonymous measurement, not complete anonymity. The new dashboard must aggregate only `journey_id` and never join it to existing browser/person IDs, Supabase records, email addresses, countries or other sessions. No new journey events are enabled on preview hosts; canonical production only. Privacy page is not misclassified as an ocean entry.

Approved campaign labels are first-touch within the tab-session, survive internal navigation and reset with the session. Unapproved tags are discarded rather than hashed. No arbitrary URL values enter the new schema. The old analytics SDK still has its existing sanitized page/referrer fields; this branch does not expand them.

### What each word means

- `entered`: loaded the route; case entry only for known actual case routes.
- `viewed` reading section: visible viewport intersection for at least 2 active seconds. Merely jumping past is not a view. `engaged`: 10 active visible seconds (page engagement is active-page time). Neither proves reading or comprehension.
- Ocean case `viewed`: preview; `opened`: actual archive case. They are not interchangeable.
- `clicked` résumé/contact: link action, not completed download, sent email or hiring outcome.
- Dive `completed`: resurfaced, not all content explored.
- Tour `completed`: deliberately chose surface/explore at the terminal stop; chapters can be skipped. The regular Guided Dive emits `full`. The schema accepts the retired `highlights` label only for compatibility; it is not a launch mode. A takeover is not failure. `skipped` is only an explicit early exit/explore/surface, never an inferred missing event. “Not observed” includes ongoing sessions, blockers, telemetry loss and content not seen.
- Feedback `submitted`: intake returned `saved:true`. Opted-out feedback still reaches Supabase, so analytics totals are not actual feedback totals. Safety-stop/reading/summary are separated only in analytics; existing intake/schema is unchanged. Reading/summary depth is zero (surface), and no source is smuggled into the note.

## Dashboard delivery

`release/analytics/journey-dashboard.json` is an **additive configuration pack**, not an executable deployment. New session-key denominators, ordered sequence funnel and transition aggregation need custom HogQL rather than native person funnels. No query exposes session IDs, visitors or feedback content. Seven tiles: status/freshness, section seen/not-observed, first-observation ordered case-to-intent, approved attribution, tour outcomes, feedback entry points, common coarse transitions.

The live taxonomy was checked before creating this pack: `journey_step` is absent because code has not shipped. A zero must be labelled **Awaiting instrumentation or traffic**, not “0% conversion.” All seven HogQL templates compiled and returned expected fixture aggregates on 18 December 2026. Synthetic HogQL fixture checks validate query logic without inserting fake production events; actual new-property queries cannot be verified until approved release. Keep the existing dashboard tiles usable meanwhile. A rolling 7-day window is explicit; changing the date picker alone must not be advertised as changing hard-coded SQL windows.

The owner should open the authenticated PostHog dashboard and use its supported auto-refresh option if available. Re-query on opening/refresh; show latest observed event. This is not guaranteed instantaneous or a background webpage process. No public dashboard link, public browser dashboard, API key proxy, credential export, person drill-down or new database is needed.

## Release gates

1. Root verifies the published #73 tree matches the revised editorial candidate tested here before stacking this branch. The editorial early queue and journey outbox are integrated but independent. Do not deploy a stale base over editorial/performance/controls PRs.
2. Run lint, service/unit/build integrity and mocked browser tests. Check full log feedback at phone/tablet/desktop, Keyboard Escape/focus, retry with unchanged payload preserving idempotency key, edited payload new key; never submit test notes to production.
3. Root verifies dashboard privacy/permissions (`is_shared:false`) and appends reviewed tiles. Do not overwrite eight current tiles. Full raw feedback remains in the existing private Supabase notebook, not PostHog. Do not expose database keys or write schema.
4. After authorized code release, verify first real or explicitly permitted QA event schema and all query results. Record release date/version; do not backfill missing earlier journeys. Validate SDK consent opt-out and no previews in live data. Real-device Safari remains a manual gate.
5. Data policy recommendation for owner review: retain raw journey events 90 days; retain only aggregate weekly comparisons up to 12 months if useful. Review voluntary feedback/photos after 12 months and delete when no longer needed. These are **recommendations, not settings applied or a deletion promise**. Existing backend and vendor technical logs follow separate policies.


## Writing and production-only coverage (Dec 2026)

Writing and article pages now use the same opt-out-aware collector and an additive finite journey vocabulary: `writing` and `article` entry/engagement, `article_audio` started. `article_audio_clicked` records the first deliberate play-button click and `article_audio_started` is emitted on first real native playback—not on an idle player, attempted/failed load, pause/resume, or voice/speed choice. Each is at most once per article page and carries no custom properties; the existing sanitized path identifies the article. The journey records the matching coarse `article_audio` click/start stages. No listening duration, media URL, playback position, voice choice, speed, article text or visitor content is sent. The existing pseudonymous ID/storage and consent policy are unchanged. Article pages have no additional feedback widget. Finite reading CTA actions now distinguish home, section navigation, project card, project external link, reef, Bookshelf, Writing and article clicks. The journey records the intended destination as `clicked`, separately from actual `entered`/`engaged` observations. Contact, résumé and feedback continue using their existing dedicated event hooks. Credits and the privacy utility are not measured; privacy toggle remains operational.

All base analytics now only initialize on the four exact current Vercel production aliases (canonical, historical rho alias, team project production alias and main branch alias). The tab-session journey retains the stricter canonical-host guard. Nonproduction hosts cannot contribute new events, but historical preview traffic remains in PostHog. For historical audience reporting filter the `$host` event property by the production allowlist in `analytics-privacy.js`, and exclude bot/automation classes. The existing dashboard's older pageview tile has no host/test-account filter; update its filter separately, without deleting history. In reports distinguish coarse measured tab-sessions from PostHog sessions and people.

### FAQ, feedback and funnel interpretation

The FAQ records deliberate question submission, answer completion, failure or explicit stop. Feedback records open, validated send attempt, failure and acknowledged save. Only fixed event names and the feedback entry surface are captured. Questions, answers, record IDs, ratings, reasons, names, email addresses, notes, attachments and provider detail are not copied to PostHog. Private Supabase intake is the independent source of submission counts and content.

For aggregate report and chart setup, see [the funnel/query recipes](analytics/funnel-recipes.md). These templates are for the private dashboard, not a dashboard update. The new stages cannot be measured before release.
