# Pajulahti production hosting plan

Launch the full standalone guest app without the campus map at **`opas.kolmekampusta.fi`** using **Vercel Pro and Neon Launch**. Start with Pajulahti. Keep the existing Drupal website at `www.kolmekampusta.fi`. An ordinary link from Drupal is enough for launch. [Sharing selected public content with Drupal](#drupal-integration-in-milestone-2) follows in the second [roadmap milestone](FUTURE_PLANS.md#2-reduce-operational-workload).

**Status.** The [first hosted rehearsal](ops/STAGING.md#first-hosted-rehearsal) verified the private Vercel guide and worker with Neon, private Blob and an encrypted EU R2 restore. The [continuous preview scheduler](ops/RECOVERY.md#protected-scheduler-and-s3-checks) runs separately in Frankfurt. Its first unattended copy passed signed receipt and manifest verification. The [full preview and closed production projects](#separate-vercel-environments) have separate data stores. The week of measurements, operational checks, owner approval, production release and DNS changes are pending.

## Separate Vercel environments

| Purpose | Release path | Access and data |
| --- | --- | --- |
| Public sample and branch demo | Root Vercel project on `main` and `review` | Browser-local sample data. No Neon connection or shared staff sessions. |
| [Full preview](https://pajulahti-guide-stg-1228.vercel.app/) | [Checked app releases](ops/STAGING.md#publish-a-reviewed-app-change) to the dedicated `-stg-1228` projects | Vercel sign-in on every address. Fictional records in Neon, private Blob, local test outbox and half-hourly encrypted EU backups. |
| Closed production | Separate, unlinked `-production` guide, outbox and backup projects | All URLs require Vercel sign-in. No promoted release, runtime credentials, job schedules or customer domain. Separate Neon Launch and private Blob in Frankfurt with no customer data. Separate private EU R2 bucket. |

On 28 December 2026 the Frankfurt production compute was limited to 0.25 CU with a five-minute idle timeout and observed idle. The production database and Blob store had no Vercel project connections. Both stores were private and the production R2 bucket had no public endpoint or custom domains. No preview token grants access to the production bucket.

Keep production free of customer records. The [Frankfurt installation](ops/PRODUCTION.md#frankfurt-installation) contains only the database identity record. All three service roles have login disabled. The [isolated hosted restore](ops/PRODUCTION.md#isolated-frankfurt-rehearsal) used fictional data and a disposable key. Production still needs offline key custody, independent alerts, a restart rehearsal and explicit release approval. Do not relax the preview guards, clone customer records to preview or attach a production integration to the root sample. Keep DNS, real imports and email separately gated.

After 4 January, review additional usage for preview and closed production at USD 5 against a monthly USD 10 monitoring target. The target does not stop provider billing. Use [the backup procedure](ops/RECOVERY.md#continuous-preview-backups) for credential renewal and continuity.

## Monthly cost

**Budget €40–50 per month before VAT** for the pilot, including the existing Vercel Pro subscription. A small database active all month comes to about **€38 total**, or **€19 extra** if the current Pro team has enough unused capacity. The budget allows some room for variation. It is not a spending cap.

| Database usage in one month | Compute unit hours | Neon including data and history | Total with Pro and backups | Extra over existing Pro |
| --- | ---: | ---: | ---: | ---: |
| Intermittent, 0.25 compute units for 240 hours | 60 | USD 6.91 | €25.68 | €6.98 |
| **Pilot estimate**, 0.25 compute units for 730 hours | 182.5 | USD 19.90 | **€37.82** | **€19.12** |
| Busier, 0.50 compute units on average for 730 hours | 365 | USD 39.24 | €55.91 | €37.21 |

Prices checked 27 December 2026. Convert USD totals before rounding using [the ECB reference rate](https://www.ecb.europa.eu/stats/shared/pdf/eurofxref.pdf) of USD 1.0695 per euro on 24 December. These are planning scenarios. The prototype did not measure production traffic.

| Cost item | Assumptions for the pilot |
| --- | --- |
| [Vercel Pro](https://vercel.com/docs/plans/pro-plan) | USD 20 per month includes one deploying seat and USD 20 in shared infrastructure credit. Assume the existing team's plan and credits cover delivery, functions, scheduled work and images. For example, 5 GB of [Frankfurt Blob storage](https://vercel.com/docs/pricing/regional-pricing/fra1) costs about USD 0.13 before credits. Check other projects' usage first. |
| [Neon Launch](https://neon.com/pricing) | Multiply compute unit hours by USD 0.106. Add USD 0.35 for 1 GB of database storage and USD 0.20 for 1 GB of [restore history](https://neon.com/docs/introduction/plans). Assume total outbound traffic including backups stays within 500 GB per project per month. Excess costs USD 0.09 per GB. |
| [Independent backups on Cloudflare R2](https://developers.cloudflare.com/r2/pricing/) | Assume 40 GB of retained Standard storage, 10 GB of free allowance available and operations within the free tier. Use the announced January 2027 rate for new subscriptions of USD 0.0185 per billable GB-month. The remaining 30 GB costs about USD 0.56. |
| [Guest address](https://vercel.com/docs/domains/working-with-domains/add-a-domain) | Use the existing domain and Vercel-managed HTTPS. No new domain purchase or additional hosting subscription for the subdomain. |

The estimates exclude VAT, additional developer seats, separately billed staging or backup workers, email delivery, existing Drupal costs and one-time migration work. Recalculate after a representative week and a busy arrival day. Set spend alerts on Vercel and Neon. Compare the increase in the first bills with the last column.

**What changes the bill most?** Neon Launch can [suspend compute after five idle minutes](https://neon.com/docs/guides/scale-to-zero-guide). The SQLite [survey timer](surveys.js) checks every 30 seconds. The private PostgreSQL rehearsal packages a separate worker for up to 96 scheduled runs per day. The visible [programme](src/Programme.jsx) and [coupon wallet](src/CouponWallet.jsx) also refresh about once a minute. Frequent database checks, monitoring and backups all count towards active time. Schedule work around due times, cache public information and measure database activity before budgeting for the intermittent case.

## What the prototype proved

The Neon and Vercel prototype verified draft isolation, version checks and exact undo on a fictional Pajulahti guide. A restricted login could save a draft and could not publish it. Each test covered one document in a transaction that rolled back. The local assessment in `poc/neon/README.md` describes the trial. Staff sign-in, simultaneous writers, real publishing, private uploads, scheduled delivery, load and disaster recovery still need testing.

The [current Node app](server.js) uses SQLite, local files and an in-process timer. Keep the [single-server rehearsal](README.md#rehearse-pajulahti-hosting-locally) and [storage tests](tests/hosting.test.js) available as a reference and fallback during migration. The existing volume setup and `npm start` instructions apply to that version only.

## Launch architecture

| Surface | Production design |
| --- | --- |
| Guest entry | Open `opas.kolmekampusta.fi` directly to Pajulahti. Use `opas.kolmekampusta.fi/pajulahti` for campus QR codes so they still open the correct guide after expansion. Reserve `/kisakallio` for the next campus. |
| App and API | Keep the React/Vite frontend. Run the server routes as [Vercel Functions in Frankfurt](https://vercel.com/docs/functions/configuring-functions/region). Serve the guide, `/admin`, staff preview, surveys and `/api` on the same HTTPS origin. Guests can open public pages without a Vercel login. |
| Data | Use a separate production [Neon PostgreSQL project in Frankfurt](https://neon.com/docs/introduction/regions). Keep database credentials on the server. Use a restricted runtime role, separate migration and backup roles, and [pooled connections](https://neon.com/docs/connect/connection-pooling) for requests. |
| Media | Store uploads in [private Vercel Blob](https://vercel.com/docs/vercel-blob) in Frankfurt. Serve approved public images only while referenced by a published document. Keep draft and historical images available to authorised staff. |
| Releases | Create a separate production Vercel project with its own build configuration. Deploy reviewed, tested `main` changes there. Staff publish content through the admin panel without waiting for a code release. |
| Review and staging | [Vercel](vercel.json) publishes the [public sample](https://3k-guests.vercel.app/) from `main`. The [interactive preview](https://3k-demo.vercel.app/) builds from `review` and requires Vercel sign-in. Keep GitHub Pages disabled. Protect full staging with sign-in and separate test data, keys and storage. Keep live credentials out of previews, demos and the proof. |

### Measure and control usage

The [public guide](postgres/README.md#public-guide-and-usage) uses mandatory revalidation and revision checks. Do not set a positive shared lifetime or serve stale content after withdrawal. The wallet skips the extra initial page-show fetch and backs off on errors. Anonymous programme and wallet reads skip absent session lookups. Keep personalised responses out of shared caches even when an offer is public.

Before launch, measure a representative week and a busy arrival in protected staging. Record aggregate counts only. Compare function requests, duration, bytes served, Blob reads, database transfer and compute hours with the [monthly assumptions](#monthly-cost). Include up to 96 worker runs and 48 full backups per day. Multiply daily totals by 30 for a first estimate. Configure provider alerts at 50%, 80% and 100% of the approved pilot budget. Investigate traffic and backup transfer before increasing any ceiling. Recheck after the first invoice. The local tests do not measure hosting spend or configure provider alerts.

## Migration and launch checks

### 1. Verify staff workflows privately

- Run the same guide, staff and Content API tests on disposable SQLite and PostgreSQL databases. Move drafts, published content, history, undo snapshots and key revocations first. Preserve exact document text, authors and version numbers.
- Use one checked-out connection per transaction. Race two editors, force a failed publication and verify that undo preserves unrelated later edits. Keep publishing staff-only. Codex remains local with draft permissions. Claude and Copilot remain deferred.
- Rehearse the migration of staff, stay, activity, survey, Klubi, tag and coupon tables. Verify all 17 application tables and the separate database identity, relationships, uniqueness rules and campus boundaries. Use a private setup process. Refuse requests against an unexpected database, environment or schema version. Run migrations separately from web requests.
- Extend [review CI](.github/workflows/review.yml) with the PostgreSQL tests and a production build check. Keep `npm run verify` and both demos working. Exclude local databases, attachments, setup files and secrets from builds.

**Ready when** staff can sign in, preview, publish and restore a revision on private staging, while guests see only approved Pajulahti and shared content. Test direct URLs, API responses, search and images as well as the campus picker.

### 2. Move uploads, caching and scheduled work

- Preserve the existing 16 MB upload limit with [authorised direct uploads](https://vercel.com/docs/vercel-blob/client-upload). Validate file type, size and image contents before use. Process photos privately and check that unpublished images stay inaccessible to guests.
- [Cache public responses](https://vercel.com/docs/caching/cache-control-headers) by campus and language. Refresh them on publish, correction or withdrawal. Keep drafts, guest sessions, offers, event entitlements, survey links and answers out of shared caches. Preserve same-origin checks and secure cookies.
- Replace the timer with a scheduled worker backed by the [invitation queue](surveyQueue.js). Claim due rows atomically, set an expiry on each claim and record a unique delivery key per invitation. Handle [missed and overlapping runs](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs). Check uncertain delivery with the provider before retrying. Keep Brevo disconnected and staging in test outbox mode.

**Ready when** a large upload, a withdrawn publication, a redeploy during a send, duplicate triggers and Helsinki daylight-saving changes all behave correctly. Test a busy arrival with several signed-in guests and confirm that private offers never cross accounts.

### 3. Rehearse recovery

The [recovery runbook](ops/RECOVERY.md) includes an encrypted logical backup, a twice-hourly worker configuration and a restore rehearsal. The first scheduled EU copy and restore passed. Confirm the midnight tier, retention policy and independent alerting.

Aim to lose **at most one hour of changes** and **restore service within four hours**. Verify these agreed targets in a service-level drill. The pilot owner holds responsibility for the recovery key. IT will propose custody and emergency access procedures.

1. The fictional rehearsal uses seven days of [Neon point-in-time recovery](https://neon.com/docs/postgres/backup-restore/branch-restore). Agree the production window with the privacy owner. Test recovery of an accidental edit into an isolated copy.
2. Every 30 minutes, run a protected [PostgreSQL export](https://neon.com/docs/guides/export-neon-postgres-compatible) over a direct connection and capture newly referenced images, including drafts and older revisions. Track each set with file checksums, timestamps, schema version and release ID. Mark it complete only after verifying every reference.
3. Encrypt each set before sending it to a separate [EU-restricted R2 bucket](https://developers.cloudflare.com/r2/reference/data-location/). Keep the recovery key separate. After approval, use [retention locks](https://developers.cloudflare.com/r2/buckets/bucket-locks/) and [expiry rules](https://developers.cloudflare.com/r2/buckets/object-lifecycles/). The privacy owner will propose separate retention periods for frequent and daily copies. Keep shared media until the last referencing backup expires.
4. Measure outbound data at Neon before committing to this schedule. At 1,460 exports per month, 200 MB sent per export consumes about 292 GB. Sending 1 GB each time would add USD 86.40 in excess transfer alone, before app traffic. If necessary, switch to incremental backups with verified full restores and reprice the worker.
5. Alert on failures or a verified copy older than one hour. Before launch and monthly thereafter, restore an off-site set into a fresh environment with sending disabled. Check row counts, relationships, media, history, exact undo and pending invitations. Time the exercise and remove test copies securely.

**Ready when** an operator can restore the service without the original database or media store. Before reopening, expire sessions, reconcile revoked keys, deletions and any invitations already sent, then resume processing.

### 4. Approve access and data handling

The [technical review and data-owner checklist](ops/SECURITY.md) records implemented controls, the staging erasure procedure and outstanding decisions. Customer data remains out of scope until approval.

- Require named accounts with multifactor authentication. Separate stay and code access for reception, content and campaign editing for marketing, publication for designated publishers and guest exports for approved leads. Set shared rate limits for staff, guest and Klubi sign-in. Test attempts from a shared campus Wi-Fi address and verify proxy handling.
- Separate hosting, database and backup administration. Scope secrets to the correct environment, rehearse rotation and exclude guest details, tokens, cookies and request bodies from logs. Keep any future production Content API key limited to the approved campus and draft workflow.
- The pilot owner coordinates the reviews with specialists as needed. Check provider agreements, data locations and transfers. The privacy owner proposes retention periods. Include [Vercel](https://vercel.com/legal/dpa), [Neon](https://neon.com/platform-terms) and [Cloudflare](https://www.cloudflare.com/cloudflare-customer-dpa/). Verify neutral event names, structured feedback without free text, photo rights and deletion rules for stays, answers, logs, exports and backups.

**Ready when** anonymous, guest, staff and assistant access tests pass, and the data owner approves what can be collected and retained.

### 5. Open the guest address

First complete the [protected staging checklist](ops/STAGING.md). The staging build accepts only its pinned Vercel project alias and staging database. It cannot serve the production domain.

1. Rehearse with fictional data, then freeze edits and take a consistent SQLite backup with its uploads. Import approved shared and Pajulahti content, history, drafts, review records and media. Compare versions and checksums. Exclude sample stays, setup codes, credentials, sessions and test campaigns.
2. After release approval, add only `opas.kolmekampusta.fi` to the production project. Set the project-specific [CNAME at the existing DNS provider](https://vercel.com/docs/domains/working-with-domains/add-a-domain). Leave `www`, the root domain and mail records unchanged. Verify [HTTPS](https://vercel.com/docs/domains/set-up-custom-domain), allowed origins, staff protection and signed-out guest access. Check Finnish, English and Swedish links on real phones before printing QR codes.
3. Verify the full Pajulahti release with fictional users, including personal programmes, activities, structured surveys, Klubi, coupon use and staff access. Exclude the campus map and test direct routes. Check that only designated publishers can publish and only approved leads can export guest data. Approve real guest imports and email delivery separately. Require a controlled delivery test before wider sending. The pilot owner leads incident response. Agree how to monitor errors, availability, queue age, failed sends, backup freshness and spend.
4. For a failed release, roll back compatible code against current data. For damaged data, pause writes and sends, preserve the current state, restore separately and reconcile newer records. Once PostgreSQL accepts new writes, switching directly to the old SQLite copy would lose them.

Review Pajulahti feedback, cost and recovery results before enabling Kisakallio.

## Drupal integration in milestone 2

After the pilot, trial one public block showing Pajulahti opening hours on the existing Drupal site. Staff publish once in the guide. Drupal reads a cached copy containing only approved public fields for the relevant campus and language. Keep login, personal programmes, Klubi, targeted offers, surveys and administration on the guest domain.

Refresh the block on publication and remove withdrawn or expired information. If the copy is stale or unavailable, show a link to the guide. Check corrections, expiry, translations and outages before adding menus, activities or notices. Drupal needs no database credentials or access to drafts. No Drupal code, embedded app or content synchronisation is required for launch.
