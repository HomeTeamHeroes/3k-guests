# Pajulahti on Neon and Vercel

**Decision.** PostgreSQL can preserve the guide's draft, published copy and original text for undo. The [production hosting plan](../../PRODUCTION_HOSTING.md) uses Vercel Pro and Neon Launch. Run the existing staff and Content API tests against local SQLite and a private PostgreSQL deployment. Keep SQLite as a fallback until upload, background job and recovery tests also pass. No production cutover or DNS change is part of this proof.

## What was tested

The [fixture](scripts/fixture.js) creates an in-memory SQLite database with one fictional bilingual breakfast card, draft version 7 and publication 4. It has no path or connection argument. The separate Neon project in Frankfurt received just that document and publication. The Vercel function in Frankfurt uses a restricted login and one checked-out connection for the entire transaction.

| Check | Observed on the protected preview |
| --- | --- |
| Read | Guest hours were 07:00–09:00. The private draft showed 07:30–09:30. |
| Save | A change to 08:00–10:00 advanced the draft to version 8. The same SQL statement saved the original in a snapshot. |
| Conflict | A second write using version 7 affected zero rows and created no snapshot. This simulates a stale writer within one transaction. |
| Undo | Version 9 matched the original 620 bytes, including Finnish text and whitespace. The published guide stayed unchanged. |
| Cleanup | The transaction rolled back even on success. A separate Neon read confirmed version 7, publication 4, zero snapshots and exact agreement with the source. Repeating the test succeeded. |
| Access | Signed-out page, GET and POST requests redirected to Vercel sign-in. An authenticated unsupported action returned 403. The login has no permission to update live content or add a publication. |

The page shows a fixed scenario. It does not expose a general editor, staff authentication, publish action or real guide. The proof uses a reduced snapshot schema and supports only immediate undo. It does not test multi-session lock contention, the full validator, concurrent staff merges, live traffic, backups, email or file storage.

## Run locally

Use Node 24 from the repository root.

```sh
cd poc/neon
npm ci --ignore-scripts
npm test
```

[Tests](tests/proof.test.js) run the same schema, grants, statements and HTTP handler against in-memory SQLite and PostgreSQL via PGlite. They require no credentials or hosted services. The [isolated CI job](../../.github/workflows/neon-proof.yml) uses this folder's lockfile. Existing app, demo and CI commands stay separate.

## Reproduce the private preview

1. Create a **separate, empty** Neon project. As its owner, run [schema.sql](sql/schema.sql) and the SQL printed by `npm run --silent fixture` in one transaction. This one-time script intentionally fails on an existing schema or duplicate records. The SQLite rows include an explicit revision, so the script advances the PostgreSQL identity sequence.
2. Create the non-owner login `pajulahti_demo` with read access scoped to `pajulahti_poc`, then apply [grants.sql](sql/grants.sql). It needs SELECT, updates to draft and version, and limited snapshot writes. Never use the database owner for the function.
3. Use an isolated Vercel project with Node 24, no Git integration, no customer domain and [Vercel Authentication for All Deployments](https://vercel.com/docs/deployment-protection#all-deployments). Set this **before** deploying. [Vercel can classify the first deployment as Production](https://vercel.com/docs/deployments/environments). The [build check](scripts/check-preview.js) rejects that environment. Confirm the environment on each deployment.
4. Save the login's [pooled Neon URL](https://neon.com/docs/connect/connection-pooling) with TLS verification as the sensitive, Preview-only variable `PAJULAHTI_POC_DATABASE_URL`. Keep it out of the repository, browser and logs. The function ignores `DATABASE_URL`. It uses [Vercel's pool lifecycle hook](https://vercel.com/docs/functions/functions-api-reference/vercel-functions-package) and discards a failed connection.
5. Deploy only `api/`, `lib/`, `public/`, `scripts/check-preview.js`, `package.json`, `package-lock.json` and `vercel.json` from this folder. Verify a signed-out request to both `/` and `/api/proof` reaches sign-in. Sign in, choose **Run rehearsal**, then reload. The values above should be unchanged. Revoke any automation credential created by a CLI test.
6. Keep these metered resources only while evaluation continues. When retired, remove the proof deployment and its preview credential, then the isolated proof database. Do not reuse the sample schema or credentials for staff.

## Migration assessment

The [server](../../server.js) opens synchronous SQLite, creates tables and holds a write lock with `BEGIN IMMEDIATE`. The app has **16 application tables** plus the hosted volume's `storage_identity`. Changing the driver alone cannot preserve those assumptions across concurrent functions.

| Area | Work required before switching |
| --- | --- |
| [Guide](../../guideDocuments.js), [snapshots](../../draftSnapshots.js) and [keys](../../contentKeys.js) | Migrate `docs`, `history`, `draft_snapshots` and `content_keys`. Keep raw draft, live, history and original payloads in [PostgreSQL json](https://www.postgresql.org/docs/18/datatype-json.html) and select as text. `jsonb` normalizes whitespace and object order. Keep the raw document separate from upgraded display defaults. Carry over author, selector, closure and version metadata. Rotate integration secrets and preserve revocations. |
| Staff access | Replace file-based setup for `auth` with a private one-time operator action. Explicitly clear setup and old hash fields during upserts. Invalidate `sessions` on cutover. Retain secure cookies, CSRF checks, staff-only publish and campus scoping. Use a shared rate limiter with trusted proxy information. |
| [Stays and surveys](../../surveyQueue.js) | Migrate `programmes`, `stays`, `visit_sessions`, `activity_plans`, `campaigns` and `invitations`. Keep foreign key cascades, SET NULL, stay deduplication and the partial unique invitation index. Validate NULL handling, date-only stays, Helsinki wall-clock due times including daylight-saving changes, and epoch milliseconds. Invalidate active sessions. |
| [Membership](../../coupons.js) | Migrate `klubi_members`, `klubi_sessions`, `stay_tags` and `coupons`. Preserve email uniqueness, access hashes and stay relationships. Expire sessions and check campus filtering before enabling routes. |
| [Hosted storage](../../storage.js) | Replace filesystem identity and process locks with an expected environment, database identity and schema version check. Fail closed on missing data. Run migrations separately with an owner connection, never during a request. Retain SQLite checks for local and single-server hosting. |

### Implementation order

1. **Port the guide behind an async repository.** Run the same staff, assistant and guest contract tests against SQLite and disposable PostgreSQL. Convert `?` bindings to numbered parameters, affected rows to `rowCount`, generated IDs to `RETURNING` and replace-style inserts to explicit upserts. Translate SQLite pragmas into migrations. Check bigint conversion and reset identities after importing explicit IDs. Keep drafts and guest responses distinct, including the shared guide and hosted Pajulahti scope.
2. **Prove concurrent behavior.** Use one pooled client per transaction. Apply [version predicates or row locks](https://www.postgresql.org/docs/18/transaction-iso.html) to staff save, publish, history restore and undo. Commit live, draft, history and snapshot closure together. Retain field-level conflict detection so unrelated later edits survive undo. Race two independent connections, force snapshot and publication failures, and retry only safe operations. Verify Content API keys still cannot publish.
3. **Move files and background jobs separately.** The current 16 MB upload path exceeds [Vercel Function body limits](https://vercel.com/docs/functions/limitations). Use signed direct uploads into private storage, check and process images before use, and authorize by explicit published references instead of `instr(live, ...)`. Back up historical media. Replace the server timer and startup reset of sending rows with a scheduled worker, atomic leases, idempotency keys and reconciliation of uncertain sends. Start staging with the worker disabled and no SMTP credentials.
4. **Rehearse import and recovery.** Take a consistent SQLite backup including committed WAL changes, inventory uploads, validate relationships and import into a fresh environment. Compare counts, exact document bytes, versions, history, pending snapshots, outstanding jobs and file checksums. Configure a [Neon restore window](https://neon.com/docs/postgres/backup-restore/history-window) plus independent encrypted database and media backups. Time a [point-in-time restore](https://neon.com/docs/postgres/backup-restore/branch-restore) and an off-site restore without mail delivery. Check staff sign-in, preview, publication, undo and guest privacy on the restored copy.
5. **Cut over only after approval.** Pause writes and mail, take a final export, repeat reconciliation and run smoke tests before opening the customer domain. Retain a protected SQLite backup. Revert to it directly only before new PostgreSQL writes. After that, freeze writes and reconcile the delta first. Resume a single sender after checking delivery state.
