# Photo intake retry and deployment
An unchanged same-ID replay succeeds only when the private row's path, size and
note match and the stored JPEG bytes match exactly. A lost upload or metadata
acknowledgement is reconciled without upserting or deleting the immutable photo.
All retries still count toward both quota limits. If storage succeeds but the
metadata row does not commit, the same bytes can complete the row on retry.

Failed requests may leave a private unreferenced object. Review and clean up old
unreferenced objects manually only after checking that no row references them and
after the retry window. Never delete a possibly concurrent successful upload.
Existing rows with missing or inconsistent objects fail closed and need owner
reconciliation. No schema or access-policy change is needed.

After review, deploy the revised intake Edge Function separately using the existing
authorized deployment process. The website deployment does not update it. Verify
the function in a test environment with synthetic photo and lost-ack fixtures
before release; no real visitor data is needed.

Run `npm run test:services` for exact-byte replay/partial write/concurrency
reconciliation and the existing privacy, feedback, quotas and FAQ checks.
