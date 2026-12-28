# Protected Pajulahti staging

**The production domain is out of scope.** The app package accepts only a separate staging database and a pinned project alias ending in `.vercel.app`. No project, database, DNS entry, storage allocation or deployment is created by the build. Use fictional records and a separate private image store. Keep the existing public demo and Neon proof isolated.

## Prepare a candidate

1. Confirm the tested main commit. Run `npm ci`, `npm run build:staging` and record the printed directory under `tmp`. The [builder](../scripts/build-staging.js) copies the Express runtime, built React assets, selected public SVGs, package metadata and Frankfurt project configuration. Never upload the checkout or the parent of this directory.
2. Run the [PostgreSQL contracts](../postgres/README.md#run-the-contracts). The [packaging tests](../tests/staging-postgres.js) import the generated server and send HTTP requests through it with simulated platform headers. These tests do not establish that the real deployment is protected.
3. With approval for the hosting resources, provision a separate Frankfurt Neon staging project, restricted runtime role and private Frankfurt Blob store. Follow the [migration, staff and image instructions](../postgres/README.md). Never use a production connection, preview credentials or the proof database.
4. Create an unlinked, dedicated staging project. Enable [deployment protection](https://vercel.com/docs/deployment-protection) covering **all** its URLs, including its production alias, before uploading the candidate. Confirm the team and project ID with the operator. Do not rely on an unlisted URL or the robots header for privacy. Keep system environment variables enabled. Use Node 24, the [Express runtime](https://vercel.com/docs/frameworks/backend/express), Frankfurt compute and the generated directory as the project root.
5. The production environment of this **staging project** runs the protected rehearsal. Set `GUIDE_STAGING_PROJECT_ID` to the expected project ID and `GUIDE_STAGING_ORIGIN` to the exact HTTPS alias from `VERCEL_PROJECT_PRODUCTION_URL` without a trailing slash. Supply `GUIDE_PG_ENV=staging`, `GUIDE_PG_ID`, `GUIDE_PG_URL`, `GUIDE_STAFF_MFA_KEY`, `GUIDE_BLOB_READ_WRITE_TOKEN` and initially `SURVEY_QUEUE_PAUSED=1`. Limit credentials to this environment. No SMTP, operator, migration, backup or SQLite settings. Keep the [outbox worker](../postgres/README.md#scheduled-test-outbox) in its own project.
6. After confirming deployment protection and environment isolation, deploy only the generated package to the staging project. Record the deployment identifier and source SHA. Test in an unauthenticated browser first. If the guide, APIs or assets are accessible, restrict the project immediately. Keep customer access closed.

## Hosted evidence required

| Exercise | Expected result |
| --- | --- |
| Browser and mobile | Sign in through the platform. Verify the guide opens directly to Pajulahti, the map and deep links work, and Finnish, English and Swedish remain available. No starter photos or second campus. |
| Health and security | Check `/healthz` and `/readyz` under protection, trusted address limits, origin policy, secure staff cookies, MFA reset and offboarding. Verify no private data in logs and no cookies or API keys in the build. |
| Publishing | Two editors contend on one version. A separate guest sees the last published text. Publish, withdraw and restore a revision. Verify draft-only Content API access and exact undo. |
| Files | Upload a near-limit phone image directly. Verify conversion, inaccessible originals, publication, withdrawal and historical access. |
| Guest data | Rehearse a fictional stay, activity plan, Klubi, targeted coupon, survey completion and deletion with separate devices. Check overlapping worker runs, downtime and recovery using only the local test outbox. |
| Operations | Record a representative week and arrival peak, apply budget alerts, run the [recovery drill](RECOVERY.md), complete [security and data-owner checks](SECURITY.md) and assign an incident owner. |

Record exceptions and approvals outside the public repository. Keep the release on hold until they are resolved. Production needs a separate target and reviewed production configuration, approved content, a frozen migration, release approval and separate DNS authorisation. Only the exact guest subdomain may change. Real guest imports and email each need a separate decision.
