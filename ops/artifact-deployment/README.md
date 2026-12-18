# Artifact-only deployment without a permanent token

GitHub Actions packages the portfolio and standalone console separately. Its trusted main-branch trigger uses its short-lived Actions token only with GitHub's API. The token stays in the runner; only artifact IDs and expiring, single-artifact links are sent to the existing GitHub OIDC-authenticated endpoint. No database, new listener, or persistent credential.

The notifier records delivery metadata only **after** its existing OIDC checks for issuer, repository, owner/repository ID, branch, workflow and audience pass. It leaves the same deployment flags for the existing dispatcher. The independent stager verifies current main, successful GitHub run, exact artifact and SHA-256 from GitHub before safely unpacking files. A missing, stale or invalid delivery never falls back to running Node/npm or publishing an older build. Nginx's existing release health check and rollback stay in place.

## Production cutover
1. Keep the current guard that blocks local builds. Validate the installed receiver and dispatcher against this integration before changing host files.
2. Install the two Python files under root-owned `/usr/local/libexec/osher_stage_actions_release.py` and `/usr/local/libexec/osher_record_artifact_delivery.py`. Import recorder in the existing notifier and call it immediately after verified OIDC and before creating the existing flag. Catch rejectable metadata without echoing token/headers. Bodyless legacy requests must not silently fall back to local builds.
3. Confirm the actual systemd RuntimeDirectory is `/run/osher-site-notify` (adjust the code if not), notifier's service UID and the build service's dynamic user. Create a dedicated system group `osher-artifact-read`, with no login users. The parent runtime directory permits traversal only; its inbox and manifests allow group read, never group write. Existing flags stay private. Add the notifier and artifact-only build drop-ins. Keep the old pause override installed permanently as a lower precedence safety guard.
4. Verify dry-run and reject malformed or oversize input; correct unsigned registry URLs must not be allowed. Test the current GitHub runner's actual redirect host against the strict Azure artifact-storage origin allowlist. If it differs, verify the actual provider before updating the list. Never loosen origin checks to arbitrary URLs.
5. Merge only once host compatibility is verified. Canary the portfolio and console, verifying fresh SHA and HTTP health. The catalog repository requires the corresponding sender and trigger workflow before its guard can be superseded. Ordinary fallback checks with no recent delivery are safe no-ops; a job rerun can mint a fresh delivery. Don't treat acceptance (202) as publication.
6. Wire publishing/health journal phase markers at the operations they label. Sender and staging log verified steps only, never secrets or URLs.

## Split portfolio and private dashboard releases

The manual portfolio workflow (`deploy.yml`) and dashboard workflow
(`deploy-dashboard.yml`) each upload only their own bundle. The portfolio
bundle still contains its public demo. The same approved OIDC delivery
workflow and exact endpoint deliver one target at a time; their identity and
network policies stay unchanged. The dashboard uses GitHub's source run ID to
pair delivery and build, even when two builds use the same revision.

For cutover from the paired workflow, back up and upgrade the existing service
with the pinned `install-split-targets.sh` **before merging the workflow
change**. It verifies the installed helper versions, preserves legacy paired
deliveries during migration, and restores the old files if the receiver or
collector does not start. After merging, check one artifact in each build,
both delivery jobs, and both serving revisions. Independently dispatch each
workflow against main when needed; the other site must receive no request.
