# Release gate for safe preview and production deploys

This supersedes the old static-only prebuilt fallback instructions in the README.
The static bundle cannot serve the FAQ API. The discontinued preparation command
intentionally exits nonzero rather than creating an incomplete deployable artifact.

- Prefer the normal Git integration. If unavailable, use an authenticated source
  deployment from the repository root with the existing project linked and its
  configuration inspected. Create a preview via `vercel deploy`; production
  deployment is a separate reviewed action via `vercel deploy --prod` of the same
  verified source revision. Never deploy bare `dist/` or handcrafted prebuilt
  output. The integrated build packages the FAQ function.
- Before production, verify the preview revision and the real API route. A
  same-origin JSON POST containing an empty object to `/api/ask` must return
  HTTP 400 with the application's JSON validation error, never HTML or 404.
  This invalid-input route check cannot initiate inference or a database write.
  Use the normal smoke suite as well; a failed check blocks release.
- Record and verify the currently serving deployment and its exact commit as the
  rollback target. The historic release record is not sufficient.
- After production release, verify exact serving commit and repeat the route
  and smoke checks. If they fail, restore the verified previous deployment.

These steps are operational guidance, not authorization to deploy or call a
live service as part of a read-only audit.
