# Private Pajulahti guide rehearsal

Use Node 24, `npm ci` and `npm run build`. The app uses SQLite by default. The public Vercel sample and protected preview are static builds. Keep all database variables out of both builds.

## Run the contracts

1. Start a disposable PostgreSQL 18 instance listening only on 127.0.0.1. Use a throwaway administrator with permission to create databases and roles.
2. In the test shell only, set `GUIDE_TEST_POSTGRES` to its administrator URL ending in `/postgres`. Run `npm run test:postgres`. Each test file creates a random database and restricted login and removes them on completion. Discard the cluster after testing.
3. In a clean shell without database variables, run `npm run verify` for SQLite and the static sample under `/3k-guests/`. Review CI also tests the Vercel build at `/`.

The [Content API](../tests/content.test.js), [MCP](../tests/mcp.test.js) and [staff browser](../tests/assistant-edits.test.js) suites exercise the same HTTP handlers. The PostgreSQL run holds a row lock until two blocked editors are visible in separate sessions, checks guest reads, then releases the lock. The [import tests](../tests/postgres.js) compare original text, versions, history and recovery records, verify key rotation and use the next generated IDs.

The [shared tests](../tests/shared-postgres.js) package both guides with the built pilot assets. Rebuild after UI changes. The [interruption tests](../tests/shared-phone.js) use Playwright with Chrome or Chromium (set `CHROME_PATH` for a nonstandard installation). Browser requests for the two simulated HTTPS hosts are routed exclusively to the loopback applications. Keep the [switch tests](../tests/shared-switch.js), fixture locks and simulated connection failures in this disposable environment.

## Rehearse privately with fictional data

Use a separate empty staging database. For Neon use a private Frankfurt staging project and verified TLS. Store credentials in separate process environments. Use a PostgreSQL URL with no query options or just `sslmode=verify-full`. The server ignores generic `DATABASE_URL` and the proof's variables.

1. Create a dedicated runtime login using SQL with no elevated privileges or role memberships. In a migration shell, set `GUIDE_MIGRATION_URL` to the owner's direct URL and `GUIDE_RUNTIME_ROLE` to that login name. Run `npm run guide:migrate -- --sample` once. Alternatively pass a frozen fictional SQLite backup path in place of `--sample`. The importer opens it read-only and carries over only shared and Pajulahti docs, history, assistant snapshots and key records. It preserves revoked timestamps and revokes remaining keys. It does not copy files. An existing guide schema causes the transaction to fail.
2. In a fresh app shell, configure the [staff MFA key](#staff-access) and set `GUIDE_PG_ID` to the printed UUID, `GUIDE_PG_ENV=staging`, `GUIDE_PG_URL` to the runtime login's pooled URL and `DATA_DIR` to a new private directory outside the site. Leave hosting flags, SMTP and operator credentials unset. Run `npm start`. The rehearsal binds to loopback, restricts the guide to Pajulahti and shared content and leaves scheduled work to a separate process. Sign in at `/admin` with an operator-provisioned account.
3. In a separate operator shell, set the same ID and environment and use `GUIDE_OPERATOR_URL` for a login with schema usage, read access to identity and docs, and select, insert and revocation privileges on content_keys. Use the [key CLI](../README.md) to issue a fresh Pajulahti key and revoke it after testing. Never give the assistant a database login or staff cookie.
4. Save a draft, preview it, check the guest copy in a separate session, publish, and restore an earlier revision to draft. Verify that staff can undo assistant changes and that an overlapping edit blocks undo.

Every guide transaction checks the environment, schema version, database identity, login and scope count on the checked-out connection. The app runtime can publish through the staff routes. The Content API exposes only scoped reads and targeted draft writes. Uploads default to a separate local directory. Keep this loopback server private. Use the [separate staging package](../ops/STAGING.md) for a protected deployment against pooled Neon. See the [hosted rehearsal results](../ops/STAGING.md#first-hosted-rehearsal) and remaining checks before considering production migration.

## Public guide and usage

The guest app requests `GET /api/public/guide` without cookies on loopback. On the staging alias the browser includes the platform protection cookie. The guide handler never uses session data. It accepts no query options or authorization. Only this JSON response is eligible for public caching. The local starter-photo variant stays private. Browsers must revalidate before reuse. An unchanged ETag returns 304 with no body. Hashed build assets can be reused for a year. Previews, the compatibility API, session requests, personal offers, survey data and uploads stay outside shared caches.

Each PostgreSQL process keeps the published copy for each campus and shared content, separated by photo policy. All languages travel together for instant switching. A single query checks the database identity and latest publication per document and fetches only changed bodies. Concurrent readers waiting before a query starts share the result. A failed check never falls back to stale data. Publish through the staff workflow so the publication record and live data commit together. Restart processes after an offline database replacement.

In the [cache contract](../tests/public.test.js), two batches of 100 simultaneous calls to one process used two PostgreSQL statements and transferred two document bodies in total. A draft edit transferred none. Publishing Pajulahti transferred one. This measures application behavior in one process. Real HTTP arrival timing, cold starts and the number of instances affect results.

## Private images

Use a dedicated **private** Frankfurt Blob store for fictional staging. In the PostgreSQL app shell set `GUIDE_BLOB_READ_WRITE_TOKEN` to that store's secret instead of using `DATA_DIR`. The app ignores automatic Blob variables. Keep the token out of public demos, browser build variables and logs. Verify private access on the provider before testing. Do not mix stores between environments.

Staff request a ten-minute ticket limited to one incoming path, the declared image type and at most 16 MiB. The browser uploads directly. The server verifies the staff namespace, counts streamed bytes and decodes the image. Only the processed WebP is available through the guide. The original is removed after processing and has a one-day expiry for abandoned uploads. Historical images are retained. The guest route checks the current publication on every read.

After a fictional database import, freeze edits and use a separate operator shell with `GUIDE_OPERATOR_URL` (read access to identity, docs, history and draft_snapshots), the matching ID, environment and staging Blob token. Run `npm run guide:images -- path/to/frozen/uploads`. This copies and reads back referenced WebPs from drafts, live copies, history and assistant snapshots. A missing file or different existing object stops the check. Fix the problem before retrying. Do not switch stores until it passes.

The [browser and migration tests](../tests/blob-postgres.js) use real SDK calls with simulated storage HTTP. On protected staging, verify a near-limit phone photo, CORS, token expiry, original cleanup, direct URL denial, historical restore, guest reads and withdrawal with the actual private store.

## Guest workflows

The PostgreSQL rehearsal runs all 18 application tables plus the database identity without a SQLite file. The default migration still excludes customer records. To rehearse the full import on a new database, use `npm run guide:migrate -- path/to/fictional.sqlite --fictional-guests` with a disposable fictional fixture only. This copies Pajulahti stays, plans, programmes, campaigns, invitations, tags, coupons and any member or stay coupon receipts plus the shared Klubi roster, including access hashes. Use a fixture without any real members. Login sessions are excluded. The optional import retains survey links and answers, so keep the new database private.

The [survey tests](../tests/surveys.test.js) race imports, activity plan saves, campaign confirmations and submissions. The [coupon tests](../tests/coupons.test.js) check that two Klubi sessions confirming the same public or member offer get one receipt and the same server timestamp. They also cover fresh sign-ins, separate accounts, participant offers and code rotation. PostgreSQL releases immediately due test invitations to the private outbox when a staff member confirms the campaign. Future invitations use the scheduled worker. SMTP remains disabled.

### Scheduled test outbox

Run `npm run outbox` once with only the runtime PostgreSQL settings. It catches up overdue local invitations by Helsinki wall time, removes expired sessions and survey tokens and reports counts and the oldest pending minute. Each invocation claims up to 500 records with a two-minute lease, skips locks held by other workers and commits the release only for its own valid claim. Run again to drain a backlog. A stopped process leaves no mail side effects. Cancellation or stay deletion invalidates the claim. A released token stays unchanged across retries. The delivery key is unique per invitation and never returned to the browser.

Each campus runs one private worker at **07:00 UTC** daily (09:00 Finnish winter time, 10:00 summer time). The same invocation cleans up expired records and prepares up to 500 due local survey links. The workers share a schedule and build, but each has access only to its own campus database. Survey answers are saved on submission. No results polling or email delivery runs here.

The midnight backups, 00:10 UTC verification and 03:00 UTC shared database snapshot run independently. Leave them in place when replacing the workers. Check both scheduled responses and overdue counts after the switch. Invitations due after the cutoff, missed runs and excess batches carry over to the next morning. If necessary, inspect the queue and replay the authenticated local job for that campus. Never log links or guest details.

For the private staging worker, run `npm run build:worker` from the repository root. The printed directory contains a standalone Node project with a single Frankfurt function and one `0 7 * * *` schedule. Use a separate Vercel staging project with that directory as its deployable root. Set only its staging runtime settings, a separate random `CRON_SECRET` of at least 32 characters and the pause flag. Start with `SURVEY_QUEUE_PAUSED=1` on both the app and worker for migrations and restores. Let outstanding runs drain before taking a frozen copy. Set both to 0 after verification. [Vercel cron](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs) runs on the production deployment of that isolated staging project. Never add this schedule to the public demo. Verify the bearer check, missed runs, aggregate counts and database activity on staging. Alert on failures, missing runs and persistently overdue rows.

The worker never touches SMTP delivery states or calls a provider. Preserve any uncertain delivery for manual provider reconciliation by delivery key before considering a retry. Live delivery requires a separate integration and approval. The SQLite fallback keeps its original local timer.

## Backup and restore

See the [independent recovery runbook](../ops/RECOVERY.md) for the staging backup, age key custody, EU archive, restore and freshness checks. Never reuse the source project for a recovery drill.

## Staff access

These commands operate on **one existing campus database**. They cannot create a shared sign-in or grant the combined staging administrator permissions. For the new model, use the [shared identity rules and transition checks](../ops/SHARED_KLUBI.md).

Fresh installations and the protected rehearsal use schema version 8. Version 6 adds `coupon_uses` for timestamped member and stay receipts. Deleting a local member or stay removes its receipts. The [shared membership safeguard](../ops/SHARED_KLUBI.md#shared-membership-removal) is enforced by the guide API. Database cascades still apply to direct SQL deletes. Version 7 has staff roles without receipts. Combining both features requires version 8. Upgrading legacy staff accounts revokes their sessions and discards the old survey flag.

For staging on versions 1 to 7, back up with the current release and test the upgrade on a restored copy. Quiesce the app and worker between backup runs. Use the original migration shell with the expected `GUIDE_PG_ID` and run `npm run guide:migrate -- --upgrade` from the new release. The migration checks the identity, environment, role and original version. Deploy the matching app, worker and backup scheduler together. Follow the [backup continuity checks](../ops/RECOVERY.md#backup-continuity-across-the-staff-role-upgrade) before retiring the old monitor configuration.

For versions 1 to 4, the upgrade also adds any missing guest tables, assigns delivery keys to existing invitations and clears older staff sessions. It keeps PostgreSQL accounts, guide records and invitation status. Reset every earlier staff account to enrol an authenticator before signing in. Existing staff passwords, setup codes and sessions from SQLite are excluded.

In both the staging app and the dedicated staff operator shell set `GUIDE_STAFF_MFA_KEY` to the same secret-manager value, 32 random bytes encoded as unpadded base64url. Use a separate key per environment. Staging refuses to start without it. Only disposable test databases can run the compatibility contracts without a key. Never send the key to a browser. Keep the key stable across restarts. To rotate it, stop sign-ins, clear sessions, replace the key in both environments and reset all staff through verified channels.

For each add or reset set `GUIDE_MFA_ENROLLMENT_FILE` to a new absolute PNG path in a private folder outside the checkout. The operator command creates a single authenticator QR there and prints the separate setup code. Verify identity before sharing the QR privately, deliver the setup code separately and remove the temporary file after enrolment. A lost phone requires a verified operator reset.

Use the operator shell with `GUIDE_OPERATOR_URL`, `GUIDE_PG_ENV=staging` and `GUIDE_PG_ID`. A staff operator needs schema usage, read access to identity and docs, select, insert and update on auth, and select and delete on sessions. Use a separate role from the Content API key operator. The following examples use fictional accounts.

```sh
npm run staff -- add test.editor editor
npm run staff -- add test.reception reception
npm run staff -- add test.marketing marketing
npm run staff -- add test.publisher publisher
npm run staff -- add test.lead export-lead
npm run staff -- reset test.publisher publisher
npm run staff -- disable test.editor
```

Assign one role per account. The upgrade clears all staff sessions, maps existing publishers to publisher and other legacy accounts to editor, and discards the old survey flag. The operator must explicitly provision every guest-facing role. The old `--surveys` flag is rejected. Reset replaces the role and credentials and expires all sessions. Disable retires the credentials and sessions. Use reset to reactivate an account.

| Role | Pilot access |
| --- | --- |
| editor | Edit, preview, upload, undo and restore guide drafts. |
| marketing | Editor capabilities plus programme and coupon drafts, campaign counts, scheduling, cancellation and aggregate reporting. |
| publisher | Review and publish the saved guide revision. Approve or hide a specific version of a programme or coupon. Hide a live item before marketing changes it. |
| reception | Import stays. Look up one email at a time, show individual codes, manage membership and tags and open a ready local test invitation. |
| export-lead | Select a campaign and export its numeric ratings. No roster, invitation identifiers, timestamps, contact details or historical text. |

The pilot UI uses the PostgreSQL server. The development SQLite account retains full local administration. Keep it separate from customer data.


Add and reset print a private single-use code valid for one hour. Deliver it individually. Never place it in a ticket, log or source file. On first sign-in enter the username, setup code, a new password of at least 12 characters and a six-digit authenticator code. Leave the setup code empty on subsequent visits and use a new authenticator code each time. Sessions expire after eight hours. Login limits are shared through PostgreSQL and use the socket peer on loopback. Before hosted use, verify trusted proxy addressing, MFA, rate limits and account recovery with staff.
