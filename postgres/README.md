# Private Pajulahti guide rehearsal

Use Node 24, `npm ci` and `npm run build`. The app uses SQLite by default. GitHub Pages and the Vercel review demo still build static samples. Keep all database variables out of those projects.

## Run the contracts

1. Start a disposable PostgreSQL 18 instance listening only on 127.0.0.1. Use a throwaway administrator with permission to create databases and roles.
2. In the test shell only, set `GUIDE_TEST_POSTGRES` to its administrator URL ending in `/postgres`. Run `npm run test:postgres`. Each test file creates a random database and restricted login and removes them on completion. Discard the cluster after testing.
3. In a clean shell without database variables, run `npm run verify` for SQLite and GitHub Pages. Review CI also tests the root-path Vercel build.

The [Content API](../tests/content.test.js), [MCP](../tests/mcp.test.js) and [staff browser](../tests/assistant-edits.test.js) suites exercise the same HTTP handlers. The PostgreSQL run holds a row lock until two blocked editors are visible in separate sessions, checks guest reads, then releases the lock. The [import tests](../tests/postgres.js) compare original text, versions, history and recovery records, verify key rotation and use the next generated IDs.

## Rehearse privately with fictional data

Use a separate empty staging database. For Neon use a private Frankfurt staging project and verified TLS. Store credentials in separate process environments. Use a PostgreSQL URL with no query options or just `sslmode=verify-full`. The server ignores generic `DATABASE_URL` and the proof's variables.

1. Create a dedicated runtime login using SQL with no elevated privileges or role memberships. In a migration shell, set `GUIDE_MIGRATION_URL` to the owner's direct URL and `GUIDE_RUNTIME_ROLE` to that login name. Run `npm run guide:migrate -- --sample` once. Alternatively pass a frozen fictional SQLite backup path in place of `--sample`. The importer opens it read-only and carries over only shared and Pajulahti docs, history, assistant snapshots and key records. It preserves revoked timestamps and revokes remaining keys. It does not copy files. An existing guide schema causes the transaction to fail.
2. In a fresh app shell, set `GUIDE_PG_ID` to the printed UUID, `GUIDE_PG_ENV=staging`, `GUIDE_PG_URL` to the runtime login's pooled URL and `DATA_DIR` to a new private directory outside the site. Leave hosting flags, SMTP and operator credentials unset. Run `npm start`. The rehearsal binds to loopback, restricts the guide to Pajulahti and shared content and pauses the survey queue. Use the local setup code at `/admin`.
3. In a separate operator shell, set the same ID and environment and use `GUIDE_OPERATOR_URL` for a login with schema usage, read access to identity and docs, and select, insert and revocation privileges on content_keys. Use the [key CLI](../README.md) to issue a fresh Pajulahti key and revoke it after testing. Never give the assistant a database login or staff cookie.
4. Save a draft, preview it, check the guest copy in a separate session, publish, and restore an earlier revision to draft. Verify that staff can undo assistant changes and that an overlapping edit blocks undo.

Every guide transaction checks the environment, schema version, database identity, login and scope count on the checked-out connection. The app runtime can publish through the staff routes. The Content API exposes only scoped reads and targeted draft writes. Authentication, other application records and uploaded files still depend on local storage. Do not expose this rehearsal as a hosted server. A protected Vercel deployment against pooled Neon, production migration and recovery are separate checks.
