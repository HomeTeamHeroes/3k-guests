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

## First hosted rehearsal

On 28 December 2026 the [tested package](https://github.com/HomeTeamHeroes/3k-guests/commit/ceeb94035f34797e6bc6ee3aad4652e6c12c47d4) ran on separate protected Vercel projects in Frankfurt. The guide and worker used a new Neon Launch PostgreSQL 18 database. The guide used private Frankfurt Blob storage. Automated tests used fictional records and staff accounts. Staging credentials stayed out of both public demos. The production domain remains unchanged.

| Exercise | Observed result |
| --- | --- |
| Access | A signed-in browser opened the guide in Finnish, English and Swedish and loaded the campus map. Staff signed in with an authenticator. The editor could neither publish nor open survey data. After disabling test accounts and revoking temporary credentials, all 20 anonymous and revoked-access probes redirected to Vercel sign-in. |
| Drafts | Two HTTPS edits at one version returned 200 and 409. Guest content stayed unchanged. Staff undo restored the exact draft. The Content API key could neither publish nor access another campus. A separate transaction test against Neon verified rollback and reads during a lock. |
| Images and caching | A browser uploaded a synthetic 16,668,901-byte PNG. The app returned a 4,096-pixel-wide WebP. A private-store check confirmed direct access returned 403 and the temporary source was removed. Guests could see a published image until withdrawal. Staff retained history access. All 20 concurrent requests with the current guide ETag returned 304 with no body. |
| Test outbox | A fictional stay had a private programme. The 15-minute worker released a test invitation due at 10:43 at 10:45 Helsinki time. Two concurrent repeat runs found no pending work. A request missing the worker credential returned 401. Two simultaneous submissions yielded one response in reporting. No mail was sent. |
| Recovery | A point-in-time branch recovered version 1 while the source remained at version 3. A separate manual [encrypted restore](RECOVERY.md#evidence-and-limits) included a historical private image. |

These are initial checks. Measure the full rehearsal period, verify the remaining [roadmap checks](../FUTURE_PLANS.md#pajulahti-launch-progress) and repeat on real phones with staff. Keep deployment identifiers, incident notes, credentials and billing records in private operations records.
