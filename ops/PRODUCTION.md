# Closed production environments

The service owner controls incident response, recovery keys and restart approval. Keep the approved contact details and provider inventory in a private record. Never put secrets, recovery identities, customer exports, connection strings or access codes in Git, CI output, tickets or chat.

## Production readiness

### Paired production preparation

On 29 December 2026 both campuses had separate guide, outbox and backup projects on the existing Vercel team. All six required Vercel sign-in on every URL, used Node 24 in Frankfurt and had only their default domains. Each had zero deployments, linked repositories, runtime variables, schedules and protection bypass keys. Each campus had an empty private Frankfurt Blob store with no connections and an empty EU Standard R2 bucket with public access disabled.

| Production check | Pajulahti | Kisakallio |
| --- | --- | --- |
| Vercel Marketplace Neon | PostgreSQL 18, Frankfurt | PostgreSQL 18, Frankfurt |
| Active compute and recovery history on 30 December | 0.25 CU, five-minute idle timeout, seven days | 0.25 CU, five-minute idle timeout, seven days |
| Provider maintenance window, UTC | 01:00–02:00 | 00:00–01:00 |
| Database at installation | Schema 8, 18 empty application tables, eight unused sequences and three dormant roles | Schema 8, 18 empty application tables, eight unused sequences and three dormant roles |
| After the closed transfer on 30 December | Two documents, two initial publications, three dormant roles | Two documents, two initial publications, three dormant roles |

After [PR #40](https://github.com/HomeTeamHeroes/3k-guests/pull/40) merged on 29 December 2026, the approved `f68483d` and merge `b8df0c2` had identical trees. The Kisakallio installation used the pinned empty database and branch from the protected inventory. A naming conflict in the verification query rolled back the first transaction. A separate read found no schema or roles. The corrected verification ran inside the installation transaction and passed before commit.

Independent reads of both databases confirmed their project and branch bindings, all nine campus checks, four production constraints and the table counts above. The app, outbox and reader permissions passed positive and negative checks, including access to staff roles, invitation tokens, survey answers and session expiry. No service passwords were created. Anonymous HTTPS requests to the actual customer guide, admin and public guide API paths returned 404 on both undeployed sites.

Keep the provider-assigned maintenance windows unchanged. Both production endpoints match the active preview compute settings. The production defaults for **new** endpoints remain 1 CU with an idle timeout of zero. Check the actual compute limits and suspend timeout on a recovery branch before use. Recheck metered compute and storage costs before enabling scheduled activity.

Run `npm run build:campuses` to produce a separate closed guide, application candidate, outbox and backup writer for each campus. Keep the labelled paths together with the reviewed commit. The builder fixes the campus in each package. The candidate requires the matching Vercel host, Frankfurt project, production login, two guide documents, private image marker and paused queue. It rejects customer domains. A failed storage check returns 503. The closed package never mounts the application. Neither build publishes, connects a store or starts jobs.

1. **Do not rerun the installer on either campus.** The [installation procedure](#what-is-safe-to-prepare) is for new, empty targets only. Always specify the campus explicitly. Keep the two inventories outside Git.
2. Preserve the [transferred guides](#closed-content-transfer). Do not repeat the initial import or synchronise later preview edits automatically. Use protected editors for final staff changes after access approval. Review English and Finland Swedish against the Finnish original. AI assistance remains confined to previews.
3. Keep recovery settings and receipt directories separate. For Kisakallio use `node scripts/production-recovery.js --campus kisakallio verify` and the same campus argument before `writer` or `restore`. Use `kisakallio-recovery-production` and the watchdog scope `kisakallio-production`. Use the corresponding Pajulahti names for Pajulahti. The original CLI without a campus argument still targets Pajulahti. A signed preview receipt cannot establish production recovery.
4. Continue the [customer access checks](#before-opening-customer-access) separately for each campus. Independent monitoring remains deferred. No release, live service credentials, schedules, DNS, customer imports or mail are authorised by the infrastructure setup.

### Earlier Pajulahti review

**Keep the service closed.** On 29 December 2026 a read-only Vercel inventory confirmed that the Pajulahti guide, outbox and backup projects required sign-in on every deployment. Each used Frankfurt (`fra1`) and Node 24, with just its default Vercel domain. None had a promoted deployment, Git connection, environment variables or scheduled jobs. The [database installation record](#frankfurt-installation) is from 28 December. This inventory did not connect to that database. Both previews have their own half-hourly backups. Neither protects production.

The three packages built locally from [`f84ef48`](https://github.com/HomeTeamHeroes/3k-guests/commit/f84ef48be1ccd3737f92ad16e043e8f7834c38fa). All 16 [runtime](../tests/production-runtime.js) and [backup schedule](../tests/backup-schedule.test.js) checks passed, including denial of customer routes, rejection of mismatched storage and detection of a stopped verifier.

On a disposable PostgreSQL 18 instance, the [production tests](../tests/production-postgres.js) confirmed that a fresh installation starts empty with dormant roles. The backup writer respected the reader lock and verified a retry. Restoring a signed snapshot recovered guide data, images and Klubi coupon receipts without reviving sessions.

### Closed content transfer

On 30 December 2026 the owner authorised the guide transfer for both campuses. The operator used the approved [PR #43](https://github.com/HomeTeamHeroes/3k-guests/pull/43) merge tree `402d2e8`. Each database had its own transaction. The checks pinned the project, branch, schema, identity and dormant roles, locked the target documents and required all 18 application tables to be empty. A separate read after commit repeated the permission and content checks.

| Verified result | Pajulahti | Kisakallio |
| --- | --- | --- |
| Documents at production version 1 | Shared and Pajulahti | Shared and Kisakallio |
| Publication history | Original revisions 1 and 2 | Original revisions 1 and 2 |
| Other application tables | All 16 empty | All 16 empty |
| Private uploads referenced | 0 | 0 |
| Starter photos awaiting rights review | 27 | 19 |

SHA-256 comparisons matched each preview draft, live document and original history record byte for byte. Original publication times are preserved. The next revision is 3. The extra Pajulahti history consisted of two temporary image tests and their reversals. Neither the tests nor their images were transferred. No staff, guest, session, undo, access key or outbox records were copied. The starter photos remain excluded from the customer packages. The pilot view still omits maps. This is a starting point for [staff review](CONTENT_REVIEW.md), with no customer release or ongoing link to preview.

### Backup preparation after transfer

All eight local packages built. Neither writer package contained a schedule. The dormant backup readers could read all 19 tables including identity and inspect all eight sequences. They could neither change data nor advance a sequence. Both EU archives were empty with the [approved rules](#production-archive-policy) intact. Anonymous requests to the guide, admin and public guide API returned 404 on both production hosts.

All 23 runtime, scheduling and database recovery tests passed. Two additional loopback PostgreSQL 18 exercises used the exact content hashes, disposable keys, simulated private markers and in-memory archives. Each writer signed an 18-table point with zero uploads and verified the retry. Each isolated restore matched the drafts, live copies, publication history and next revision. These exercises created no production recovery point.

1. Keep the separate private transfer records with each campus inventory. Recheck the recorded hashes, target, private store and reader before activation. Stop if the baseline changed unexpectedly.
2. Complete both [offline handovers](OFFLINE_CUSTODY.md). Obtain explicit approval for each writer release and activation window. Leave customer and outbox logins disabled.
3. Use scoped storage access to place the [private marker](#verify-the-closed-application) at the recorded path without a suffix or overwrite. Check the exact private origin and path with the SDK. Both live markers are pending. Keep the stores unconnected until approved setup.
4. Configure only the [writer inputs](#prepare-independent-recovery) for the corresponding campus. Keep the offline identity off the writer. Use a separate read-only verifier and receipt directory. Verify the manual run and retry before scheduling a single writer per campus. Follow the [activation checks](#activation-decisions) for scheduled copies, isolated restore and owner-approved restart.

### Restricted administration

The [one-use administration procedure](PRODUCTION_ADMIN.md) is separate from the application, worker, backup reader and staging commands. Both campuses passed [isolated Neon rehearsals](PRODUCTION_ADMIN.md#hosted-rehearsal) on 30 December 2026. Both temporary branches are gone. Keep administration inactive until the owner approves a specific live case, including named participants, credential delivery, independent receipt custody and any required recovery evidence.

### Before opening customer access

- [ ] **Rehearse recovery with the owner.** Agree privately where the owner will retrieve the offline key. After approval, use a representative fictional dataset and [fresh isolated stores](#restore-into-an-isolated-project). Record the snapshot time, incident time, key retrieval, verified restore and authorised test restart in UTC. Count provisioning and owner response. Confirm at most one hour of lost changes and recovery within four hours.
- [ ] **Prove alert delivery.** Run the [verifier and independent probe](#monitor-the-verifier) separately. Stop the test verifier, confirm the operator receives and acknowledges the alert, then verify the recovery notification. Leave the preview schedules running throughout.
- [x] **Run both customer packages locally in isolation.** On 29 December 2026 the [mobile rehearsal](CUSTOMER_REHEARSAL.md) passed for Pajulahti and Kisakallio using the candidate sources from `a7a8f71`, disposable PostgreSQL 18 databases and simulated private storage. Both [closed fallbacks](../scripts/production-entry.js) denied access even with a publisher session.
- [x] **Verify an isolated hosted release and rollback.** On 29 December 2026 both [hosted tests](CUSTOMER_REHEARSAL.md#protected-hosted-verification) passed with the candidate asset fix. Only test addresses were switched. This exercise used fictional data and paused delivery.
- [ ] **Record owner decisions privately.** Complete the [access and data reviews](SECURITY.md#data-owner-decisions). Staff can resolve the [33 deferred guide questions](CONTENT_REVIEW.md) later in the admin panel. Before releasing each campus, confirm the instructions, translations and image rights for the content guests will see.
- [ ] **Verify the approved deployment while closed.** Obtain approval before enabling service logins or schedules. Check the target identities, restricted permissions and private storage again. Verify signed half-hourly receipts, a midnight copy and independent monitoring for the production identity before accepting customer data.

Keep the exact release, rollback plan, test times and owner decision in the private launch record. A passing rehearsal does not authorise production deployment, customer launch, DNS changes, imports or live email. Obtain each approval separately.

## Frankfurt installation

On 28 December 2026, [PR #32](https://github.com/HomeTeamHeroes/3k-guests/pull/32) merged as `5d4e11c` with the same files as the [tested revision](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52339871889) `a0a7961`. The owner transaction installed schema 8 once in the dedicated Frankfurt database. **Do not rerun the installer on this database.**

A separate read after commit confirmed one database identity record, 18 empty application tables, eight unused sequences and four data constraints. The app, worker and backup reader have no login, elevated privileges or permission to create objects. Only the worker can run the session expiry routine. The backup reader has read-only access. The private installation inventory is stored outside Git.

The production projects remain closed. The half-hourly backups cover the separate preview. The [isolated exercise](#isolated-frankfurt-rehearsal) used disposable credentials. Before enabling production access, repeat recovery with the owner's offline key, independent monitoring and a representative dataset.

## Isolated Frankfurt rehearsal

On 28 December 2026 the team tested unpromoted Frankfurt deployments with Vercel sign-in on every address. Two disposable Neon PostgreSQL 18 projects and two private Blob stores kept the fictional records separate from the installed customer database and the full preview. The EU archive started empty. The writer used one temporary bucket credential. The monitor and restore process each used their own read-only credential.

The original writer at `c71cc02` returned HTTP 503 before writing any objects. It opened the restricted reader for export but omitted it from the scheduler's lock request. [PR #35](https://github.com/HomeTeamHeroes/3k-guests/pull/35) passes the same store to both operations. The [regression test](../tests/production-postgres.js) checks that a competing lock stops the writer, then verifies a successful write and a retry. The [review build](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52364001873) at `55056f8` passed 242 tests with one optional screenshot skipped.

| UTC checkpoint | Observed result |
| --- | --- |
| 19:03:50 | The corrected writer captured 18 tables and one private WebP. The monitor verified the signature and manifest, then retained a separate receipt. A retry returned the same snapshot. |
| 19:04:03 | The simulated incident began with a 13-second-old point. Provisioning a fresh database and private store counted toward elapsed time. |
| 19:07:45 | The closed package passed private checks against the restored resources after 3 minutes 42 seconds. The restore transaction and object transfer took 12 seconds within that interval. |
| 19:09:07 | A separate unpromoted Vercel deployment passed health and storage readiness after 5 minutes 3 seconds. Anonymous callers still encountered Vercel sign-in. Authenticated requests to guest, staff and public API routes returned 503. |

Both documents, publication history, undo data, eight sequence positions, receipt and image bytes matched. Direct anonymous image access returned 403. The restore created a fresh identity and three disabled logins. Staff credentials, content access, survey tokens, worker claims and sessions were cleared or revoked. A temporary restricted app login allowed verification. Both old Klubi sessions failed. A fresh fictional sign-in returned the original redemption time, and another attempt created no duplicate.

The hosted outbox rejected missing job authorization and remained paused. A separate local invocation of the packaged worker against the disposable source released one invitation into the local outbox and released none on retry. External delivery stayed disconnected.

The timings met the one-hour loss and four-hour recovery targets for this small exercise. The writer ran on demand. The monitor and recovery operator used separate processes on the same workstation with a disposable Windows-protected key. An unattended production backup chain, independent alert delivery, owner key handover, pilot-scale recovery and an approved service restart still need verification. No customer traffic was switched.

After verification, the operator disabled the temporary logins, removed both disposable databases and private stores, revoked the test credentials and removed the unpromoted deployments. All 22 rehearsal objects were matched to the signed backup and removed from the EU bucket. No recovery point from this exercise remains available. The separate preview scheduler continued running.

## Local recovery with the source offline

On 29 December 2026 a disposable loopback PostgreSQL 18 cluster exercised the production schema with 2,000 fictional stays, 2,000 invitations, 1,000 Klubi members, 1,000 coupon uses, 120 history entries, 24 undo records and 27 generated WebP images. The writer captured 18 tables in 4.86 seconds. The 275 archive objects totalled 16.38 MB. The exercise used a disposable key and in-memory storage.

The operator closed the backup reader, blocked connections to the source database and cleared the source images. The selected snapshot was 4.76 seconds old. With read-only access to the archive, verification, fresh database creation, restoration and local checks took **8.33 seconds**. The restore accounted for 6.22 seconds. The Node process peaked at 277 MiB of resident memory during the exercise.

Publication and undo data, stay and campaign relationships, coupon timestamps, all eight sequences and image bytes matched. The new identity had three dormant service roles. Staff credentials, sessions, API access, survey tokens and worker claims stayed disabled or cleared. A temporary application login read both publications and was disabled again. The closed HTTP entry returned 200 for health and 503 for readiness without credentials, guest routes, staff routes and jobs. The test cluster was discarded.

A second run with a fresh disposable key restored the same fictional volume and verified it in 9.02 seconds. The operator shut down the local Node process and PostgreSQL, confirmed the database refused connections, then started both in fresh processes. Restart and rechecking took **24.79 seconds**. The source database stayed offline. Both publications and the restored data matched, and sessions, claims and staff access remained inactive. The closed HTTP entry still refused guest, staff and job requests. The temporary app role returned to disabled status and the test cluster was discarded.

These timings exclude provisioning a new host, network transfer, owner key retrieval, incident response and reopening service. Repeat at representative volume with the owner's offline key, an independent monitor, isolated hosted stores and approved restart procedures before relying on the recovery targets.

## What is safe to prepare

Use the installation steps below only for a new, empty production target. For a recovery destination, skip initialization and follow the [restore procedure](#restore-into-an-isolated-project) directly.

1. Verify the review PR, the merged tree, the project IDs and the empty Frankfurt Neon project. Keep the production projects unlinked and require Vercel sign-in on **all** URLs. The [full preview](STAGING.md) continues to use separate projects and data.
2. With Node 24, run `npm ci`, `npm run verify`, the [disposable PostgreSQL tests](../postgres/README.md#run-the-contracts) and `npm run build:production`. Inspect the generated `tmp/guide-closed-*` directory. Only that directory may be staged in the dedicated guide production project. Leave automatic domain assignment off. No Git deployment, customer domain, staff setup, mail credentials, connection to the public sample or cron belongs in this package.
3. Use the reviewed [production plan](../postgres/production.js) once on the verified empty target. Generate a fresh UUID and supply the expected Neon project ID and branch ID from the private inventory. Execute the entire returned SQL statement as the database owner in a transaction. The target must have no application objects. Verify the identity, schema version 8, 18 empty application tables, eight sequences and the roles below before commit. Roll back on mismatch. The same plan runs inside the recovery installer. Do not initialize a recovery destination first.
4. Record the UUID, deployment and resulting role names privately. Check `pg_roles` for no login, no elevated privileges and no inherited roles. Confirm no service can create objects, change the identity or grant access. Verify column permissions with `has_column_privilege`, including negative checks on invitations and staff roles. Do not create a service password during preparation.

| Database role | Required access | Must remain denied |
| --- | --- | --- |
| App | Read the guide and service records, edit drafts and live documents through the staff routes, append history, handle guest actions and update sign-in state | Change staff permissions or MFA enrollment, issue Content API keys, rewrite history, change guest email or store guest names |
| Worker | Read scheduling fields, claim and release local invitations, run the fixed expiration routine | Read emails, survey answers, bearer tokens or session keys, delete live sessions, publish content |
| Backup reader | Read all 19 guide tables including identity and inspect sequence positions | Write rows, advance sequences, run expiration, obtain a recovery key |

Each role name includes the new UUID without dashes. Every checkout verifies the database identity, actual Neon project and branch, exact login and permission flags. An inherited branch copy fails those checks. Preserve that boundary during recovery.

## Verify the closed application

The package has a dedicated [entry](../scripts/production-entry.js). There is no launch variable. The process health path returns HTTP 200 with a closed status. Without credentials, readiness returns 503. All app pages, images and APIs return 503. Anonymous requests must first encounter Vercel sign-in. Test the generated package on loopback and verify deployment protection again on any unassigned candidate.

For a separately authorized private integration drill, use only a dedicated production project with the matching `GUIDE_PRODUCTION_PROJECT_ID`, `GUIDE_PG_ENV=production`, `GUIDE_PG_ID`, the pooled Frankfurt app login in `GUIDE_PG_URL`, a fresh 32-byte base64url `GUIDE_STAFF_MFA_KEY`, a dedicated private `GUIDE_BLOB_READ_WRITE_TOKEN` and `SURVEY_QUEUE_PAUSED=1`. Scope settings only to that project's production environment. Keep privileged database and storage credentials outside the web runtime. Readiness can check two approved publications when available. The outer gate still closes customer routes. Do not populate production with preview fixtures or switch on worker schedules.

For the guide and the backup writer, set `GUIDE_BLOB_ORIGIN` to the **private** HTTPS origin from the production store inventory, without a trailing slash. During approved setup, place a small non-sensitive marker at `guide/<GUIDE_PG_ID>/identity` in that store. Do not append a random suffix. [Vercel Blob metadata](https://vercel.com/docs/vercel-blob/using-blob-sdk#head) must report that exact path and origin. A missing marker, a different store or a public origin prevents readiness and backup. A restored database requires its own marker under its new ID. This check issues no writes.

## Production job packages

`npm run build:production` builds the closed guide and [two separate job packages](../scripts/build-production-jobs.js). Review CI builds all three. No package enables a timer, assigns a domain or deploys anything. The public sample and staging builds do not include these handlers.

| Generated directory | Dedicated Vercel project | Purpose |
| --- | --- | --- |
| `tmp/guide-closed-*` | `pajulahti-guide-production` | Health and readiness only. No job credentials. |
| `tmp/outbox-production-*` | `pajulahti-outbox-production` | `GET /api/cron` expires old sessions and releases due local invitations when enabled. No mail transport or image access. |
| `tmp/backup-production-*` | `pajulahti-backup-production` | `GET /api/backup` runs the encrypted writer during its approved window. No installer, restore command or recovery key. |

Keep all three projects closed. For an approved private drill, check Vercel sign-in on every URL and assign each job its own `GUIDE_PRODUCTION_PROJECT_ID`, production-only settings and independent `CRON_SECRET` of at least 32 random characters. The [job handlers](../postgres/productionJob.js) require a bearer token, the exact project and alias, Frankfurt and `GUIDE_PG_ENV=production`. Test rejection without authorization, with an incorrect project and with mixed credentials. Use the local tests for the rejection cases. Never log the token.

- Leave the outbox at `SURVEY_QUEUE_PAUSED=1`. Its paused response requires no database access. Only an approved activation supplies the pooled worker login in `GUIDE_PG_URL`, the matching `GUIDE_PG_ID` and `SURVEY_QUEUE_PAUSED=0`. Keep external email disconnected.
- The backup function uses the writer settings below. Choose one writer and one scheduler. Keep the independent monitor and recovery credentials off Vercel. Confirm a signed copy and test an isolated restore before relying on any schedule.
- For a phone review use the [protected PostgreSQL guide](https://pajulahti-guide-stg-1228.vercel.app/pajulahti?lang=fi#coupons) with fictional data. Sign in, redeem once with cashier confirmation, then sign in again on another device. Check the original time in used coupons. The local recovery test repeats this after restoring to a new database and verifies that the old sessions no longer work.

## Paired recovery safeguards

On 30 December 2026 both Frankfurt PostgreSQL 18 projects moved from one day to **seven days** of [Neon history](https://neon.com/docs/postgres/backup-restore/history-window). Separate reads confirmed 604800 seconds on each. Older discarded history cannot be recovered by extending the window. Verify the earliest available restore time before selecting a point.

### Production archive policy

The approved settings apply to each campus's separate EU Standard bucket. On 30 December the Cloudflare dashboard applied these settings and the API returned identical enabled rules. Both buckets were still empty with public access disabled, no custom domains and no CORS policy. All six production projects remained undeployed. No production backup ran and no owner key was issued during this change.

| Prefix | [Deletion and overwrite lock](https://developers.cloudflare.com/r2/buckets/bucket-locks/) | [Lifecycle expiry](https://developers.cloudflare.com/r2/buckets/object-lifecycles/) |
| --- | --- | --- |
| `frequent/` including `frequent/receipts/` | 7 days from object creation | 7 days |
| `daily/` including `daily/receipts/` | 30 days from object creation | 30 days |
| `media/` including shared image receipts | Indefinite pending reference review | No age-based deletion |

The midnight UTC slot is daily. The other half-hour slots are frequent. The existing seven-day incomplete multipart upload rule remains separate. Expiry is asynchronous. Once writes begin, record the first successful protected copies and verify actual removal after each deadline. Retain the independent receipts outside the bucket for the corresponding recovery window. Confirm remote expiry and any holds before disposing of local receipts. Keep release pins and older identities until all dependent copies are retired.

**Shared images.** A new snapshot can reuse an older image. During the monthly restore exercise, check all retained manifests for each campus and key version before proposing disposal. Include retained history, undo data, outstanding holds and image receipts. If any manifest is unavailable or a reference is uncertain, keep the image protected. Record candidates for the privacy owner. Any lock change or deletion requires separate authorisation and protection for every still-referenced object. Never lift the whole media lock to clear one image. Keep administration separate from the bucket-scoped writer.

**What was tested.** In an isolated EU test bucket, the dashboard disabled deletion of a zero-byte `frequent/` object with the seven-day rule enabled. Removal became available after the test rule was removed. The test object and bucket were removed. This verified the dashboard control. A denied API write or deletion and real time-based expiry still need observation on disposable data. No production object was used. Reconcile erasure requests before reopening a restored copy.

### Paired offline drills

The first parallel run used the [PR #41](https://github.com/HomeTeamHeroes/3k-guests/pull/41) merge tree, separate loopback PostgreSQL 18 clusters, fictional records, disposable age identities and in-memory archives. Each writer signed a point covering 18 tables and verified the same point on retry. For each restore, the operator blocked all connections to the source, discarded the original images and supplied read-only access to the archive. The closed HTTP service and PostgreSQL restarted in new processes.

| First run | Pajulahti | Kisakallio |
| --- | ---: | ---: |
| Generated WebP images | 27 | 19 |
| Age of snapshot at simulated incident | 7.51 s | 5.99 s |
| Verification, fresh database, restore and local checks | 11.46 s | 10.12 s |
| Separate restart and recheck | 44.59 s | 43.62 s |

Per campus the comparison covered 2,000 stays and invitations, 1,000 members and coupon uses, 120 history entries, 24 undo records, eight sequence positions and the image bytes. Old sessions, staff credentials, survey tokens and worker claims stayed inactive. The app login used to check the two publications returned to disabled status. Guest, staff and job routes returned 503. These local times exclude owner response, provisioning a host, network transfer and access to a real offline key.

The updated writer also checks for publication history for each document before exporting. A repeat with this change verified both restores, then the local harness reached its 45-second timeout while stopping PostgreSQL for restart. Both disposable clusters shut down during cleanup.

The full rerun with a longer local timeout passed for both campuses. Pajulahti verified the restore in 9.09 seconds and restarted and rechecked in 81.90 seconds. Kisakallio took 8.14 and 84.16 seconds respectively. The sources stayed offline and both replacement services remained closed. The drills used simulated storage. Separate tests exercised the private destination marker with simulated metadata. Repeat that check against real isolated stores during the owner exercise.

### Neon point-in-time rehearsal

On 30 December 2026 both Frankfurt projects reported a seven-day recovery setting. The operator requested each campus's 07:00 UTC state in a separate temporary branch. The two documents and two original publications matched the [transfer checksums](#closed-content-transfer). Each temporary endpoint used 0.25 CU with a 300-second idle timeout.

On each copy only, the operator saved fictional draft version 2, checked the committed content and then saved version 3. A second branch per campus used the intermediate timestamp. No write targeted either original database.

| UTC on 30 December | Pajulahti | Kisakallio |
| --- | --- | --- |
| Initial restore time reported by Neon for 07:00 | 06:53:16 | 06:53:12 |
| Fictional version 2 saved | 09:47:15 | 09:47:11 |
| Requested intermediate point | 09:47:35 | 09:47:35 |
| Intermediate point reported by Neon | 09:47:24 | 09:47:21 |
| Fictional version 3 saved | 09:47:48 | 09:47:44 |
| Restored draft / unchanged test parent / original | 2 / 3 / 1 | 2 / 3 / 1 |

Neon reported earlier points than requested. The restored hashes, including unchanged live documents and histories, confirmed the expected state in each case. Each hosted copy had zero service roles able to log in. The stored source branch differed from the actual branch, so the [application identity check](../postgres/productionStore.js) could not pass. No hosted password was issued or used. The [loopback tests](../tests/production-postgres.js) separately verified rejection of existing app, worker and reader logins, cached publication reads and backup export after a branch mismatch at both campuses.

All four temporary branches expired. A fresh inventory found only the original branch in each project. Both originals still matched their transfer checksums, sequence positions, empty operational tables and disabled roles. This proves a recent recovery point. Neither project was seven days old, so the full history window remains to be demonstrated. This exercise did not use an off-site archive or the owner's key.

### Activation decisions

**Leave both writers off.** Record the following separately in each campus's private recovery inventory. A successful preview backup or a local test cannot satisfy these checks.

| Decision or proof | Responsible party | Evidence before relying on recovery |
| --- | --- | --- |
| Source history | IT and privacy owner | [Recent points passed](#neon-point-in-time-rehearsal). Verify the oldest available point after both projects have accumulated seven days of history. |
| Archive retention | Privacy owner and storage administrator | [Short test locks passed](STAGING.md#archive-retention-checks). Verify actual seven-day and 30-day automatic disposal and review shared media references. |
| Offline key | Service owner and alternate custodian | Complete the [offline custody procedure](OFFLINE_CUSTODY.md) independently for each campus. Demonstrate retrieval without the primary custodian. |
| First writer | Release owner and operator | Authorise the restricted reader, store marker, scoped credentials, reviewed release and one scheduler. Require the campus and shared publications with history. Verify a manual run and retry, two consecutive automated half-hour slots and the midnight UTC copy with separate read-only access. Preserve signed receipts independently. |
| Recovery and restart | Incident lead and service owner | Use the exact verified slot on a fresh isolated target, time owner response and provisioning, inspect the restored data and authorise a test restart. Confirm a fresh backup chain for any replacement identity. No guest traffic or mail during the exercise. |

If any check fails, keep access closed and preserve the original source, receipts and recovery points. Independent monitoring and alert delivery remain deferred and remain launch requirements.

## Prepare independent recovery

Plan for at most one hour of lost changes and restoration within four hours. Those targets require an end-to-end timed rehearsal. Keep the preview scheduler independent. The [archive rules](#production-archive-policy) are configured. The production timers remain disabled.

Use the reviewed commit and matching Node dependencies on isolated operator hosts. Pin the source UUID, Neon project and branch, backup release, trusted UTC slot, private Blob store and EU bucket in the recovery inventory. Agree on operator access, key handover, retention and incident exceptions with the owner. Establish an offline age identity and test recovery of that key before the first production backup.

All three commands use `GUIDE_PG_ENV=production`, `SURVEY_QUEUE_PAUSED=1`, `GUIDE_PG_ID`, `GUIDE_SOURCE_PROJECT`, `GUIDE_SOURCE_BRANCH`, `GUIDE_RELEASE`, the [backup window and release boundary](RECOVERY.md#continuous-preview-backups), `GUIDE_BACKUP_SIGNING_KEY`, `GUIDE_R2_ACCOUNT`, `GUIDE_R2_BUCKET=pajulahti-recovery-production`, `GUIDE_R2_KEY` and `GUIDE_R2_SECRET`. Use different bucket credentials for each purpose. Never use the preview bucket, keys, receipt directory or owner connection. Keep the monitor's receipt copy and integrity material independently protected.

Use the campus-specific bucket and pass `--campus pajulahti` or `--campus kisakallio` before the action. The commands below show the original Pajulahti default. Keep the approved release pins identical across writer, verification and restore. For multiple changes, use [the earlier release history](RECOVERY.md#continuous-preview-backups) in `GUIDE_RELEASE_HISTORY` alongside `GUIDE_PREVIOUS_RELEASE` and `GUIDE_RELEASE_FROM` so older retained slots stay selectable.

| Command | Additional private settings and operation |
| --- | --- |
| `npm run recovery:production -- writer` | On a dedicated writer only, supply `GUIDE_BACKUP_URL` for the direct restricted reader, `GUIDE_BACKUP_RECIPIENT` for the public age recipient, `GUIDE_BLOB_ORIGIN` and `GUIDE_BLOB_READ_WRITE_TOKEN` for the source images. Use bucket-scoped object read/write. After approval, run one scheduler at minutes 00 and 30 UTC. |
| `npm run recovery:production -- verify` | On a different monitor, supply a private `GUIDE_RECEIPTS` directory and read-only object access. Check every five minutes after activation. Alert on a failure, a missing heartbeat, a missing daily copy or an age of one hour. Retain the verified slot receipts outside the writer and archive accounts. |
| `npm run recovery:production -- restore <UTC-slot>` | Use a separate recovery host, read-only object access and an independent copy of the receipt directory. Select an exact half-hour ISO UTC slot ending in Z. Supply the recovery-only fields below. |

### Monitor the verifier

The [watchdog](../scripts/recovery-watchdog.js) wraps the existing verifier. It never schedules a backup or sends a notification. Use one private status directory per environment, separate from the receipts, with synchronised clocks and a single writer.

1. On the monitor, run `node scripts/recovery-watchdog.js verify pajulahti-production /private/status` every five minutes after activation. Supply only the verifier environment above. For a preview use `pajulahti-staging` or `kisakallio-staging` with that campus's [staging monitor settings](RECOVERY.md#automated-staging-rehearsal). Set `GUIDE_PREVIEW_CAMPUS=kisakallio` for Kisakallio. The verifier has four minutes to complete. Its status file contains only scope, pass or fail and UTC time in milliseconds.
2. From a separate failure domain, use a protected read-only copy of that directory and run `node scripts/recovery-watchdog.js check pajulahti-production /private/status` with the matching scope every five minutes. This probe needs no database, archive or recovery credentials. A missing, invalid, failed, future or ten-minute-old status fails the check. Alert on nonzero exit, timeout or loss of the probe itself.
3. [Local tests](../tests/backup-schedule.test.js) detected a denied archive read, missing midnight copy, hour-old snapshot and stopped verifier. Before relying on the monitor, configure independent scheduling and alert delivery. Rehearse a host outage and confirm that the on-call operator receives and acknowledges the alert. Those external steps remain open.

## Restore into an isolated project

1. Record the incident time and stop writes and delivery on the affected service. Preserve the source and backups. If the problem is a bad release, first determine whether the prior build can use the current schema. A code rollback cannot reverse a data change.
2. Select a verified point before the incident. Measure the actual lost interval and start the recovery clock. If the point is missing or suspect, escalate to the owner. Do not silently substitute another slot. A separate Neon point-in-time recovery exercise must also account for the original branch identity and inherited credentials.
3. Provision a different, empty Frankfurt Neon project and branch plus a fresh private destination Blob store. Keep both isolated from customer traffic. Set `GUIDE_RESTORE_PROJECT`, `GUIDE_RESTORE_BRANCH`, the direct owner `GUIDE_RESTORE_URL` for the new target, `GUIDE_RESTORE_BLOB_TOKEN` and the offline `GUIDE_RECOVERY_KEY_FILE`. Verify destination store ownership before the restore. No source database login or source Blob token belongs on the recovery host.
   - Pin `GUIDE_SOURCE_BLOB_ORIGIN` from the source inventory and a different `GUIDE_RESTORE_BLOB_ORIGIN` from the target inventory. Both must be private HTTPS origins without a trailing slash.
   - In the new store only, place a non-sensitive private marker at `restore/<campus>/<target-project>/<target-branch>/identity` using the exact IDs without a random suffix. The restore CLI checks the returned path and origin before reading the offline key. Stop on mismatch. After a successful restore create the [runtime marker](#verify-the-closed-application) for the new UUID before readiness checks.
4. Run the restore command above. It compares the independently held receipt with the exact signed remote slot, verifies the encrypted manifest and parts, and checks the source, image count and release. A new identity and disabled service roles are created transactionally. Images are written under the new UUID and read back for verification. A database rollback cannot undo uploaded objects. Quarantine any incomplete destination and account for orphaned objects under the approved retention policy.
5. Verify both documents, publication history, exact draft and undo records, image bytes, coupon receipts and sequence positions against the selected point. Confirm disabled staff, revoked API keys, empty sessions, cleared survey tokens and no pending worker claims. Keep jobs paused. Reconcile erasure requests, guest access codes, Klubi credentials, pending invitations and already sent mail since the snapshot with the owner. Review whether codes must be reissued before access can resume.
6. Measure elapsed time through private application verification. Report any missed target, missing changes, cost and exceptions. Require owner approval before fresh role logins, MFA enrollment, job activation or a service restart. Establish and verify a new backup chain for the new identity. Customer launch, DNS, customer imports and live email remain separately controlled.
