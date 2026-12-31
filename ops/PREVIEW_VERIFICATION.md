# Cloud checks for preview backups

Each protected Frankfurt project, `pajulahti-verify-stg-1228` or `kisakallio-verify-stg-1228`, runs `/api/verify` every five minutes. Coordinate the [daily writer transition](RECOVERY.md#daily-staff-backups) with both verifiers. No database or image queries, restore keys, CSV files or outbound alerts are involved.

## What to check

In each verifier's Vercel function invocations, look for a scheduled GET every five minutes and status 204. Its private log records the verified UTC slot. A 503 or a missing execution needs investigation. Confirm the corresponding writer ran and compare the signed receipt history with the separate read-only operator monitor. Preserve the evidence. Never recreate a missing receipt or skip an unrecognised release.

The daily verifier checks every due UTC midnight from the last seven calendar dates within the configured backup window. Allow five minutes for today's writer to finish. A missing due copy fails verification even if yesterday's copy is intact. Check each receipt signature, source path, pinned writer release, snapshot time, distinct set, 18 tables, OIDC image access and encrypted manifest digest. The historical 29 December 2026 receipts predate the image authentication field. Keep the independent continuity checks and restore drills. A passing result cannot prove every data chunk restores, detect a stopped verifier on its own or deliver an independent alert.

## Deployment

1. Run `npm run preview:check` and compare the paired storage and endpoint policies in [STAGING.md](STAGING.md#matching-campus-settings). Run `node --test tests/preview-verifier.test.js tests/backup-schedule.test.js`. Build the tested review revision with `node scripts/build-preview-verifier.js`. Only upload the resulting isolated package.
2. Verify each target by team, project name and ID. Require no Git link, all deployments protected, no bypass, Node 24 and Frankfurt. Vercel calls the scheduled slot of these two preview-only projects production. Never target a customer project, guide, outbox or writer.
3. Use separate sensitive variables per project. Set `GUIDE_VERIFIER_PROJECT_ID`, `GUIDE_PREVIEW_CAMPUS`, `GUIDE_PG_ENV=staging`, a unique random `CRON_SECRET` and the corresponding operator reader's `GUIDE_R2_ACCOUNT`, `GUIDE_R2_BUCKET`, `GUIDE_R2_KEY`, `GUIDE_R2_SECRET`. Require object-read-only access limited to that one EU preview bucket. Copy the receipt authentication key as `GUIDE_BACKUP_SIGNING_KEY` and source identifier as `GUIDE_PG_ID`. Treat the symmetric authentication key as signing material. Never give the verifier a writer credential.
4. Pin `GUIDE_BACKUP_START`, `GUIDE_BACKUP_STOP=continuous` and `GUIDE_RELEASE` to the verified writer history. Coordinate writer changes in advance using `GUIDE_PREVIOUS_RELEASE`, `GUIDE_RELEASE_FROM` and, when needed, `GUIDE_RELEASE_HISTORY` as in [RECOVERY.md](RECOVERY.md). Keep the previous midnight pin through the transition. Do not copy the verifier commit into the writer pin.
5. Check both isolated deployments, protection, matching schedules, a real cron result for each and uninterrupted writer receipts. Repeat after rotating reader credentials. If verification fails, investigate or roll back only the affected verifier. Keep both writers running.
