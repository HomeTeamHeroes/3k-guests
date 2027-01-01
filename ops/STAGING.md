# Protected campus previews

**The production domain is out of scope.** The app package accepts only a separate staging database and a pinned project alias ending in `.vercel.app`. No project, database, DNS entry, storage allocation or deployment is created by the build. Use fictional records and a separate private image store. Keep the existing public demo and Neon proof isolated.

## Matching campus settings

Treat the two previews as a pair. Follow the [shared account rules](SHARED_KLUBI.md) for Klubi and staff access. The steps below describe the current campus deployments. Compare each service with its counterpart before and after changing settings. Record any differences and keep the change open until both campuses are verified. Preserve the last working backup schedule throughout. Never copy secrets or records between campuses to resolve a difference.

1. Run `npm run preview:check` with the authenticated Vercel CLI. It checks the paired guides, outboxes, writers and [verifiers](PREVIEW_VERIFICATION.md) for matching runtime settings, protection, environment key scopes, storage types (encrypted or sensitive), revisions and schedules. Both [outbox workers](../postgres/README.md#scheduled-test-outbox) run once daily at 07:00 UTC, after the campus copies and the 03:00 UTC shared database snapshot. Each campus has one [daily backup](RECOVERY.md#daily-staff-backups) at midnight UTC and one check at 00:10 UTC. For schedule changes use the outgoing revision for preflight and the replacement revision after promotion.
2. Compare Neon project defaults and active endpoint settings. Both previews use Frankfurt, PostgreSQL 18, 0.25 CU minimum and maximum, a 300-second idle timeout and seven days of restore history. Check both endpoints after any change to the defaults.
3. Check each private Frankfurt Blob store and EU R2 bucket for matching access, lifecycle and recovery policies. Verify continuous backups, local-only mail handling and the expected campus against each deployment. The CLI check does not compare secret values or validate these provider policies.
4. Confirm the next scheduled worker runs and independently verify [signed backup receipts](RECOVERY.md#continuous-preview-backups) for both campuses. Compare usage over the same time window. Different traffic and costs alone do not indicate different settings.

Project identifiers, origins, campus selectors, service credentials, keys, campus records and campus recovery history belong to the individual campus. Back up the shared Klubi database and staff identity records independently. Pajulahti defaults to its own campus when the selector is absent. A backup writer may need its own previous release and transition time to verify older receipts.

## Arrival and outbox checks

Use the [disposable PostgreSQL test setup](../postgres/README.md#run-the-contracts) with `GUIDE_TEST_POSTGRES` on loopback. Run `npm run build`, then `npm run test:arrivals` and `npm run test:pilot-phone`. Never point these tests at shared services.

The arrival test uses 120 fictional stays per campus, three programme groups and a shared network address. Each of 120 public requests fetches or revalidates the guide with 12 requests in flight. Ten concurrent guest flows each sign in, check their programme, sign out and verify the old session no longer works. On 29 December 2026 both campuses passed. Per campus, three concurrent outbox runs released 60 unique local invitations, preserved 20 cancellations and 40 future sends and left no claims. A replay released none.

| Campus | Workstation activity | Public request median / p95 | Four-request guest flow median / p95 |
| --- | --- | --- | --- |
| Pajulahti | No concurrent build | 33 ms / 246 ms | 146 ms / 576 ms |
| Kisakallio | No concurrent build | 15 ms / 234 ms | 117 ms / 269 ms |
| Pajulahti | Concurrent builds | 441 ms / 1,003 ms | 2,879 ms / 7,006 ms |
| Kisakallio | Concurrent builds | 92 ms / 934 ms | 1,473 ms / 2,539 ms |

Both local runs passed. The wide variation shows how much the workstation load affects these timings. Use a representative week and a real arrival period to assess hosted performance, shared Wi-Fi and cost.

On 29 December 2026 both protected preview workers ran at 09:00 UTC. A separate process claimed one fictional local invitation on each campus and stopped before release. Both workers were redeployed with unchanged code between scheduled runs. Vercel Cron reached each replacement at 09:30 UTC and received HTTP 200. Pajulahti recovered its invitation at 09:30:45 and Kisakallio at 09:30:49. Both obsolete claims were rejected, neither invitation retained a claim and both signed backup histories verified through that slot. No email was sent. See [PR #37](https://github.com/HomeTeamHeroes/3k-guests/pull/37) for the next scheduled retry and cleanup.

For the same 11 complete hours on both previews (28 December 21:00 through 29 December 08:00 UTC), Neon recorded the following successful compute starts and usage. Timings refer to the database operation alone. The billing API returned a wider window for Vercel, 28 December 08:00 through 29 December 08:00 UTC. Each total covers the named preview guide, outbox and backup projects. The campuses were provisioned at different times and did not receive equivalent traffic. These amounts exclude unassigned services and cannot establish a recurring monthly bill.

| Campus | Compute starts | Median / p95 start | CU-hours | Vercel project charges |
| --- | ---: | --- | ---: | ---: |
| Pajulahti | 29 | 522 / 4,553 ms | 0.883 | $0.3660 |
| Kisakallio | 25 | 551 / 2,448 ms | 0.968 | $0.2465 |

### Temporary upload expiry

The [Blob SDK](https://vercel.com/docs/vercel-blob/using-blob-sdk#expire-blobs-automatically) schedules the one-day TTL for UTC midnight after a full day. Vercel says deletion usually finishes within another day. Inspect the exact private incoming object with `head` and keep its upload record separate from the historical WebP images. Never delete the test object manually to make the check pass.

| Private original | Upload time (UTC) | Scheduled expiry (UTC) | Observed 30 Dec 2026 at 09:46:16 UTC |
| --- | --- | --- | --- |
| Pajulahti | 28 Dec 2026 09:45:24 | 30 Dec 2026 00:00 | Still present 9 h 46 min after scheduled expiry |
| Kisakallio | 29 Dec 2026 09:16:07 | 31 Dec 2026 00:00 | Present, expiry still ahead |

Both original uploads used the preview ticket flow. Kisakallio had no outstanding original, so the rehearsal added a 24 × 24 solid-colour PNG without attaching it to a guide. Authenticated listings and metadata matched both recorded paths, private stores and expiry timestamps. Uncached reads verified both retained Pajulahti WebPs and the one Kisakallio WebP. None had an expiry. One Pajulahti image and no Kisakallio images were referenced across drafts, live copies, publication history and undo records.

**Both deletion checks remain open.** Recheck both paths after 31 December 00:00 UTC and follow up on any remaining original. Confirm store access, a missing-object result for the exact path and its absence from a complete listing. Repeat the retained WebP reads. Record the first observed absence separately from the scheduled expiry. Investigate any original still present more than a day after its scheduled expiry.

### Archive retention checks

On 30 December 2026 at 09:44 UTC both preview R2 buckets had the seven-day incomplete multipart upload rule, no object locks and no automatic expiry of completed objects. Both production buckets matched the [production archive policy](PRODUCTION.md#production-archive-policy). All four had public access disabled and no custom domains.

An offline check evaluated the returned policies against 96 synthetic cases across the four buckets. It covered object and receipt prefixes for frequent and daily copies just before, at and after each age boundary, and media across multiple ages. All expected lock and expiry conditions matched.

Two separate disposable EU buckets then tested [Cloudflare lock enforcement](https://developers.cloudflare.com/r2/buckets/bucket-locks/) with one fictional object per campus under a 150-second lock. Both overwrites returned HTTP 409. Both delete requests returned HTTP 200 with Cloudflare error `10069`. Both original object tags remained unchanged. Check the API result and read back the object before declaring deletion successful.

After both locks elapsed, explicit deletion succeeded and both empty test buckets were removed. The production buckets remained empty with the original lock and lifecycle rules. Automatic removal at the actual seven-day and 30-day deadlines remains unverified.

## Automated phone rehearsal

On 29 December 2026 both campus runs of `npm run test:pilot-phone` passed using the pilot build, Chrome touch emulation at 360, 375 and 390 CSS pixels and separate disposable PostgreSQL 18 databases. Marketing saved and previewed an arrival edit. Only the publisher could release the change and the restored version. Reception imported two fictional guests. The tests checked the guide in three languages, separate programmes, activity choices, Klubi and coupon use, one eligible test invitation, retry behaviour, aggregate results and the export lead's numeric CSV. No mail left the test outbox.

For the [staff sessions](PILOT.md), verify the protected links and named accounts with MFA at each campus. Record phone, network, timing and handover issues during the exercise. Only staff can confirm those results.

## Kisakallio

Use the [Kisakallio guide](https://kisakallio-guide-stg-1228.vercel.app/) and [staff preview](https://kisakallio-guide-stg-1228.vercel.app/admin). The two previews share code. Each holds its own copy of the shared document and one campus document. Use a single staff identity with explicit campus grants after migration. Never copy credential rows, API keys, photos or backups from one preview into the other.

Use `GUIDE_PREVIEW_CAMPUS=kisakallio` for the fresh sample migration, app, operator commands, outbox, backup and isolated restore. The existing Pajulahti preview defaults to `pajulahti`. Each database enforces its campus with SQL constraints. The server checks its campus on startup, for each transaction and when reading public content. A mismatched deployment must fail closed. SQLite import and legacy upgrades remain Pajulahti-only.

The [routine publisher](../scripts/preview.js) handles the two guides together. Coordinate the outboxes, writers and verifiers separately. Verify the review commit, the project IDs and the campus-specific credentials before staging. Use the private Frankfurt store and the EU backup bucket with the same campus prefix and suffix. Confirm the guest guide, staff MFA, scope rejection, local outbox and a signed off-site checkpoint before accepting a new environment. Each campus has a separate recovery key and signing key. Keep all keys outside Git.

## Publish a reviewed app change

Use the [two guest and staff bookmarks per campus](../README.md#test-a-feature-on-vercel). Use fictional records and a named staff account with MFA. The [browser demo](https://3k-guests-git-review-jussi-saarinens-projects.vercel.app/demo/?lang=en) follows review independently and keeps records on the device. It cannot verify shared accounts. Keep both full guides protected. Test inboxes, private media and staff identities are present in staging.

### Automatic publishing

The [publisher workflow](../.github/workflows/paired-preview.yml) runs from main after a successful [Guestbook review](../.github/workflows/review.yml). Its first eligible run follows the merge that installs it. It cannot publish its own introduction.

1. Start from the latest main on review, push the app change and open or update the same-repository review → main PR. The owner must trigger the run. Both CI jobs must come from this run. Both Vercel checks and every other PR check must pass. Drafts, forks, different heads and unreviewed deployment tooling are ineligible. Documentation and tests alone need no guide publication.
2. The PostgreSQL job compares the merge tree with the review head and checks that both packaging paths agree. Only the built pilot browser files are retained for one day. The publisher checks the run, downloads that exact attempt with digest verification and uses main's builder to combine it with allowlisted files from the review commit. It never checks out or executes review scripts on the publishing runner.
3. Check [Paired development guides](https://github.com/HomeTeamHeroes/3k-guests/actions/workflows/paired-preview.yml) for the final **Updated both protected staff addresses** message and exact SHA. A green PR alone cannot confirm publication. Repeat the affected phone checks on both campuses. Main still requires explicit approval of the reviewed SHA.
4. If the branch changes, wait for the newest review. If the artifact expired, a job alone was retried or another provider finished late, rerun **all** review jobs for the current PR. Inspect both active revisions after a failure. Never cancel an in-progress promotion to expedite another one. A detected revision change or partial failure attempts to restore only the candidates from that run.

The [source check](../scripts/preview-run.js) rejects changes under `.github/` during planning, even alongside only tests or documentation. Expect a separate failed publisher run with “Inspect packaging, deployment or workflow changes separately”. Verify that authentication and promotion were skipped and both active guide revisions are unchanged. Workflow-only changes need no guide deployment. If the PR also changes the application, review the deployment impact and follow the applicable coordinated procedure below.

The nonsecret GitHub variable `GUIDE_PREVIEW_VERCEL_TEAM` identifies the team. Two [short-lived Vercel policies](https://vercel.com/docs/cli/oidc) require this repository and ID, the repository owner as actor, the exact workflow file on main, main ref, workflow-run event and distinct audiences. `guide-pair-inspection` reads project metadata for the guides and six paired workers. `guide-pair-publish` can deploy only to the two staging guides. Neither covers customer projects or the mail service. Keep tokens out of logs, caches and artifacts. If provider metadata is unavailable, stop and inspect the policy and active pair. Keep the existing scope restrictions.

### Operator publication and rollback

Use the operator path for the first installation, reviewed deployment changes and recovery. Let any active workflow finish first. Keep schema, worker, mail and recovery changes on their coordinated procedures. To stop automatic publication, disable the paired workflow with separate authorization. To revert an app change, put the revert through review and verify both protected guides. Do not restore an incompatible application over a changed database.

1. Use Node 24, a clean `review` checkout with `npm ci`, and the authenticated GitHub and Vercel CLIs. Run `npm run preview:check` to verify the dedicated preview project, environment scopes, Frankfurt region, stable URL and sign-in challenge. It prints the deployed commit. It never prints environment values.
2. Push the change to `review`, open the PR to `main` and wait for every check. Review the diff for changes to data contracts, permissions and job processing. Use the coordinated procedure below for schema or worker changes. The command blocks changes to known migration and worker files.
3. Run `npm run preview:publish -- <PR-number>` for an app-only update. The checkout must match the latest remote review commit. A checked open PR and its exact, tree-identical merge are supported. The command builds one package for both protected staff addresses and checks both candidates before switching either. Promotions are sequential. A failed switch triggers an attempt to restore the previous pair without overwriting a concurrent release. Verify both active revisions after any error. Staff use the same two bookmarks throughout testing, with a single shared identity and separate campus data. Vercel calls each protected project's stable slot `production`. Customer projects remain closed. Merging still requires separate approval.
4. Open the stable address, check guest content and repeat the affected staff workflow with fictional data. Confirm the previous app and new app are compatible with the same database before any app rollback. On failure check the current deployment and receipt before retrying. Never run a second scheduler against the same database.

Public sample pushes, preview changes and merging a PR cannot release the customer app. See [production isolation](../PRODUCTION_HOSTING.md#separate-vercel-environments) for the remaining gates.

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
| Browser and mobile | Sign in through the platform. Verify the guide opens directly to Pajulahti, guide deep links work, and Finnish, English and Swedish remain available. Check the pilot build excludes map navigation, embedded map assets and direct map routes. No starter photos or second campus. |
| Health and security | Check `/healthz` and `/readyz` under protection, trusted address limits, origin policy, secure staff cookies, MFA reset and offboarding. Test the separate reception, marketing, publisher and lead permissions in both the interface and API. Reject free-text feedback in direct submissions. Verify no private data in logs and no cookies or API keys in the build. |
| Publishing | Two editors contend on one version. A separate guest sees the last published text. Publish, withdraw and restore a revision. Verify draft-only Content API access and exact undo. |
| Files | Upload a near-limit phone image directly. Verify conversion, inaccessible originals, publication, withdrawal and historical access. |
| Guest data | Rehearse a fictional stay, activity plan, Klubi, targeted coupon, structured survey completion and deletion with separate devices. Check overlapping worker runs, downtime and recovery using only the local test outbox. |
| Operations | Record a representative week and arrival peak, apply budget alerts, run the [recovery drill](RECOVERY.md), complete [security and data-owner checks](SECURITY.md) and assign an incident owner. |

Record exceptions and approvals outside the public repository. Keep the release on hold until they are resolved. Production needs a separate target and reviewed production configuration, approved content, a frozen migration, release approval and separate DNS authorisation. Only the exact guest subdomain may change. Real guest imports and email each need a separate decision.

## First hosted rehearsal

On 28 December 2026 the [tested package](https://github.com/HomeTeamHeroes/3k-guests/commit/ceeb94035f34797e6bc6ee3aad4652e6c12c47d4) ran on separate protected Vercel projects in Frankfurt. The guide and worker used a new Neon Launch PostgreSQL 18 database. The guide used private Frankfurt Blob storage. Automated tests used fictional records and staff accounts. Staging credentials stayed out of both public demos. The production domain remains unchanged.

| Exercise | Observed result |
| --- | --- |
| Access | A signed-in browser opened the guide in Finnish, English and Swedish and loaded the campus map in that earlier build. The selected pilot scope now excludes the map. Staff signed in with an authenticator. The editor could neither publish nor open survey data. After disabling test accounts and revoking temporary credentials, all 20 anonymous and revoked-access probes redirected to Vercel sign-in. |
| Drafts | Two HTTPS edits at one version returned 200 and 409. Guest content stayed unchanged. Staff undo restored the exact draft. The Content API key could neither publish nor access another campus. A separate transaction test against Neon verified rollback and reads during a lock. |
| Images and caching | A browser uploaded a synthetic 16,668,901-byte PNG. The app returned a 4,096-pixel-wide WebP. A private-store check confirmed direct access returned 403 and the temporary source was removed. Guests could see a published image until withdrawal. Staff retained history access. All 20 concurrent requests with the current guide ETag returned 304 with no body. |
| Test outbox | A fictional stay had a private programme. The 15-minute worker released a test invitation due at 10:43 at 10:45 Helsinki time. Two concurrent repeat runs found no pending work. A request missing the worker credential returned 401. Two simultaneous submissions yielded one response in reporting. No mail was sent. |
| Recovery | A point-in-time branch recovered version 1 while the source remained at version 3. A separate manual [encrypted restore](RECOVERY.md#evidence-and-limits) included a historical private image. |

These are initial checks. Measure the full rehearsal period, verify the remaining [roadmap checks](../FUTURE_PLANS.md#pajulahti-launch-progress) and repeat on real phones with staff. Keep deployment identifiers, incident notes, credentials and billing records in private operations records.

## Follow-up hosted checks

The second rehearsal on 28 December 2026 used the protected guide and outbox worker on the matching coupon-receipt schema. A schema change during testing stopped the older operator client. The checks were repeated with matching code. Confirm the deployment and database version together before each rehearsal.

| Exercise | Observed result |
| --- | --- |
| Staff access | A prefilled account limit returned 429. After expiry the named test account enrolled. Reset invalidated its previous session and setup credential. A code four steps behind failed and a code one step ahead worked. The cross-origin request failed, cookies had the secure flags and disabling the account ended access. |
| Guest data | An invalid import saved nothing. Two simultaneous imports of the same quoted, two-group list added two stays exactly once. Access required a visible programme. An invalid activity overlap failed. Two sessions editing one plan returned 200 and 409. Each group saw only its own programme. |
| Offers | The guest, member, event and combined views returned their intended offers. Two simultaneous uses produced one receipt. A different group could not see it. Membership code rotation revoked the old session and logout ended the new one. |
| Worker | A due local invitation with an active claim stayed claimed. Once the claim expired, overlapping runs recovered it. Subsequent runs kept the same invitation token. This simulated an interruption, without killing a running deployment. |
| Media | A direct upload attempted after the ten-minute permission expired failed and left no object. The abandoned source was present at ten minutes. The separate one-day lifecycle check is pending. A frozen historical image imported to a fresh private namespace, matched on retry and resisted replacement with different bytes. |
| Recovery and erasure | The [downloaded EU backup](RECOVERY.md#evidence-and-limits) restored in isolation. A changed answer invalidated the erasure preview. Repeating the preview and applying it to the restored fictional stay cleared its invitation, plan, tags and coupon receipt. The other group and separate Klubi membership survived. The membership was then erased separately. |

Temporary credentials issued for these checks were revoked. Both projects redirected anonymous and retired-credential requests to Vercel sign-in. The small runtime log sample did not establish provider-wide redaction. Verify shared campus networks, device enrolment and account recovery with staff, real phones, peak traffic, a worker redeploy interruption, independent alerting and owner decisions before launch. The restored copy used a disposable local database. No live erasure or customer import was performed.

The [half-hourly staging backup](RECOVERY.md#protected-scheduler-and-s3-checks) produced a signed EU R2 recovery point without manual intervention. The ongoing preview uses the [continuous backup procedure](RECOVERY.md#continuous-preview-backups). No production service or customer backup policy has been activated.

## Protected schema 8 checks

On 28 December 2026 the app, outbox worker and encrypted backup scheduler switched to the same build in three protected Frankfurt projects. Schema 8 combines staff roles and Klubi receipts. The staged app refused the old schema before promotion. The migration checked the staging identity and excluded concurrent backup and staff writes. No active staff, staff sessions or worker claims were present. The guide history and original coupon timestamp survived. The [backup continuity exercise](RECOVERY.md#backup-continuity-across-the-staff-role-upgrade) verified the scheduled snapshots and a restore on each side of the change.

| Exercise | Observed result |
| --- | --- |
| Deployment protection | Each project alias and each direct deployment URL redirected anonymous requests to sign-in. The app and worker did the same with their retired test credentials. |
| Guest guide | The guide loaded in Finnish, English and Swedish in a 375-pixel browser viewport. The campus map was absent. Direct, nested, preview, admin, mixed-case and encoded map paths and the old artwork returned 404. The public guide contained only shared and Pajulahti content. A matching ETag returned 304. |
| Hosted assets | The browser-facing JavaScript and CSS matched all 11 files in the tested pilot package. Checks found no map controls or embedded database URLs. |
| Private operations | Without a staff session the app rejected a guide document read, an email lookup and an export. The survey endpoint rejected unexpected fields and an invalid score. The worker refused requests without its own credential and accepted an authenticated local-outbox run. |

These were automated tests with fictional records. The browser viewport does not establish real-device behaviour. Continue the owner review, device and staff rehearsal, provider log checks and recovery exercises before considering production.

## Protected staff checks

The 28 December 2026 exercise used five fictional, named MFA accounts on the protected Pajulahti deployment. Staff sign-in required the second factor and issued secure, HTTP-only cookies with strict same-site handling. A cross-origin sign-out failed. Direct requests checked each role independently of the visible menus. The browser test received no database operator credential.

| Exercise | Observed result |
| --- | --- |
| Staff permissions | Only the editor and marketing could edit guide content. Only the publisher had publication rights. A publisher could not replace the reviewed draft during publication. The other campus was unavailable. |
| Reception | Imports with a name, date of birth, notes or unsupported tag failed before adding a stay. A minimal stay succeeded. Only the correct email and stay ID returned its code. Membership and stay lookups returned separate results. |
| Programme release | Marketing could save a hidden programme. Publishing it from marketing failed. A stale publisher approval returned 409. The test guest gained access after the current revision was published. Marketing could not overwrite a visible programme. The publisher hid it again. |
| Local outbox | Marketing saw an audience count of one. Two overlapping authenticated worker requests and a repeat produced one stable invitation. No external invitation was created. |
| Survey | The mobile form showed five structured rating fields in Finnish, English and Swedish. The API rejected comments, extra keys, invalid types, fractions and out-of-range values. Two simultaneous submissions returned 200 and 409. The database contained one response with exactly the two submitted ratings. |
| Reports and exports | Marketing saw aggregate results. Only the export lead could request a single campaign's CSV. It contained five numeric rating columns with blank optional values. Requests for contact details, multiple campaigns or another campus failed. |
| Interface and revocation | Separate browser sessions showed the expected controls for each role. After all five accounts were disabled, the old lead session received 401 on export. All five sessions lost access. The database had no remaining test-account credentials or sessions. The app and worker again required platform sign-in with retired automation credentials. |

Database checks confirmed that the fictional stay and membership had empty legacy name fields. The [request log review](SECURITY.md#decisions-for-the-pajulahti-pilot) covers only the observed samples. Repeat the staff exercise on actual devices and campus networks before launch.
