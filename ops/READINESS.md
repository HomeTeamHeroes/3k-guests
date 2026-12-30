# Production readiness review

**30 December 2026 · Keep customer access closed at both campuses.** The physical phone rehearsal passed according to the project owner's report. Pajulahti is first in line for a customer pilot. Kisakallio remains on preview until the Pajulahti results have been reviewed and expansion has been approved. The [roadmap](../FUTURE_PLANS.md#pajulahti-launch-progress) tracks implementation separately from these decisions.

**Both campuses are being prepared together.** The owner reported successful builds and rehearsals. The [paired packages](PRODUCTION.md#paired-production-preparation) keep the [closed entry](../scripts/production-entry.js) available for rollback. The separate [candidate](../scripts/production-candidate.js) is for isolated validation. No package has been deployed to either customer environment. Staff will finalise content after technical preparation.

## What was verified

| Check | Pajulahti | Kisakallio |
| --- | --- | --- |
| Customer environment | Closed Frankfurt projects, schema 8 and dormant service roles | Closed Frankfurt projects, schema 8 and dormant service roles |
| Closed production content | Shared and Pajulahti, two original publications | Shared and Kisakallio, two original publications |
| Production storage | Empty private Frankfurt Blob and EU recovery bucket | Separate empty private Frankfurt Blob and EU recovery bucket |
| Protected guide | [Readiness dashboard](https://pajulahti-guide-stg-1228.vercel.app/admin/readiness) · `bd818ca` | [Readiness dashboard](https://kisakallio-guide-stg-1228.vercel.app/admin/readiness) · `bd818ca` |
| Hosted translation rehearsal | Passed at 360 px with the 09:00 example | Passed at 390 px with the original 11:00 example |
| Preview database | Schema 8, zero enabled staff, zero non-local invitations | Schema 8, zero enabled staff, zero non-local invitations |
| Preview jobs on 30 December at 06:30 UTC | Outbox HTTP 200, signed OIDC backup of 18 tables and one image | Outbox HTTP 200, signed OIDC backup of 18 tables and zero images |
| Temporary original on 30 December at 09:46 UTC | Still present after scheduled expiry at 00:00 UTC | Present, scheduled expiry 31 Dec at 00:00 UTC |
| Preview compute, 29 Dec 08:00 to 30 Dec 08:00 UTC | 1.598 CU-hours | 1.563 CU-hours |
| Monthly AI Gateway limit | $25 active | $25 active |

The [hosted tests](https://github.com/HomeTeamHeroes/3k-guests/pull/38) used fictional text. English and Swedish suggestions could be accepted separately. Equivalent clock formats passed, while changed hours, minutes, AM/PM and added quantities raised warnings. The original drafts and guest guides were unchanged. Both temporary editors were disabled and the revoked Vercel keys failed. The database review found no remaining sessions or credentials for those test accounts. The physical rehearsal report covers the overall result. Keep any role-specific exceptions and sign-offs in the private pilot record.

**Production isolation.** All six guide, outbox and backup projects required Vercel sign-in on every URL. None had a deployment, Git connection, customer domain, automation key, environment variable or schedule. Independent reads verified both [database installations](PRODUCTION.md#paired-production-preparation). The private Frankfurt Blob stores were empty and unconnected. The EU production recovery buckets were empty at setup. Preview backups protect preview data only.

**Preview settings and recovery.** All six projects passed the [paired comparison](STAGING.md#matching-campus-settings) before and after the production policy change. The deployed revisions stayed unchanged. Both private Frankfurt Blob stores were attached to their own guide and backup projects. Both midnight receipts and manifests verified on 30 December. Both campuses use PostgreSQL 18 with seven days of restore history and active endpoints at 0.25 CU with a five-minute idle timeout in production and preview. The [different managed maintenance windows](RECOVERY.md#paired-storage-and-renewal-review) remain unchanged. Review preview renewals by 26 February 2027.

**Production retention, 30 December.** Both private EU archives have [matching lock and expiry rules](PRODUCTION.md#production-archive-policy) for seven-day frequent and 30-day daily copies including receipts. Shared media is locked pending reference review. Preview retention is unchanged. The separate seven-day incomplete-upload rule in all four buckets has no effect on temporary originals in Blob.

**Closed transfer, 30 December.** Each [starting guide](PRODUCTION.md#closed-content-transfer) matched its own preview drafts, live copies and clean publication history. No rehearsal uploads, staff or guest records transferred. All 16 other application tables were empty on both sites. Anonymous guide, admin and public API requests returned 404. Staff sign-off and photo rights remain open. Later preview edits do not update production.

**Recovery preparation.** Both campuses passed [isolated recovery and restart checks](PRODUCTION.md#paired-recovery-safeguards) and [local restores of the transferred guides](PRODUCTION.md#backup-preparation-after-transfer) with disposable keys. Neither has a production archive copy yet. The owner and alternate still need to complete [offline custody](OFFLINE_CUSTODY.md). Private store markers, writer access and scheduling, recovery from scheduled copies and an authorised restart remain open. Independent monitoring remains deferred.

**Log sample.** A four-hour request metadata sample from each active guide included 111 requests, 38 of them API calls. Neither sample showed HTTP 5xx responses or matches for the tested email, rehearsal login, credential, query token or survey-answer patterns. This sampling leaves provider retention, redaction, support access and exports unverified.

## Paired operational checks

On 30 December 2026 both [Neon rehearsals](PRODUCTION.md#neon-point-in-time-rehearsal) recovered the earlier fictional draft. The original databases remained unchanged. The four temporary branches expired. Both [disposable R2 buckets](STAGING.md#archive-retention-checks) blocked deletion and overwrite during a short lock. Both were removed after the test. The complete seven-day history and automatic archive expiry checks remain open.

The [arrival tests](ARRIVAL_LOAD.md) covered 480 local arrivals across two trials, 96 closed responses during simulated storage mismatches and 48 successful retry flows. Across the [first matched preview day](ARRIVAL_LOAD.md#matched-preview-day), each campus had 48 verified signed backups and 48 successful scheduled outbox responses. The paired configuration checks passed before and after the rehearsals. All six production projects remained undeployed and the six anonymous customer requests returned 404.

The [staff and privacy rehearsal](STAFF_PRIVACY.md) passed for five roles per campus, including access denial after revocation, limited exports and erasure reconciliation after an encrypted restore. Both campuses passed the [local](PRODUCTION_ADMIN.md#rehearsal-evidence) and [hosted administration rehearsals](PRODUCTION_ADMIN.md#hosted-rehearsal). The staging commands still exclude production. Verify delivery to named recipients and independent receipt custody before seeking live case approval. Keep private rosters, decisions and access evidence outside Git.

## Decisions before customer use

Keep the approver, decision, date, evidence and next review in the organisation's controlled record for each campus. Keep credentials, names, personal data and the recovery inventory out of Git.

| Responsible role | Open work | Evidence needed to close |
| --- | --- | --- |
| Reception, local content owner and publisher | Resolve the [33 deferred guide questions](CONTENT_REVIEW.md) in the admin panel. Review Pajulahti's 14 items, Kisakallio's 13 and the six shared questions for each site. Confirm key collection, emergency guidance and accessible routes locally. | Dated approval of each campus's final Finnish, English and Finland Swedish guide, image rights, credits and publication version. |
| Staff lead and IT | Complete the [private roster](STAFF_PRIVACY.md#private-roster-template) with named MFA users and separate editing, publishing and export grants. Review reset identity checks, shared-device sign-out, campus network limits and mixed campaigns. | Approved roster, role-specific exceptions resolved and [access checks](SECURITY.md#pilot-access-checks) recorded. Do not reuse rehearsal logins. |
| Privacy owner | Review purposes, data minimisation, minors, notices, legal basis, impact assessment, contracts, subprocessors, locations, transfers and log handling. Include AI translation inputs and proposed mail delivery. | [Privacy decisions](SECURITY.md#decisions-for-the-pajulahti-pilot) for live records, history, logs and exports. Verify archive expiry and confirm erasure reconciliation with the approved operator procedure, including holds and external copies. |
| Operations | After each expiry above, confirm the expected store and original path, then verify automatic removal and continued access to retained images. | Dated [expiry checks](STAGING.md#temporary-upload-expiry) for each campus. Retry if removal is delayed. Never manually delete the evidence. |
| Operations and finance | Compare seven representative days and a busy arrival window. Review request volume, errors, start latency, compute, storage, transfer and project charges together. | Matched usage windows, approved cost limits and tested provider budget alerts. The short sample and AI limits alone cannot establish these. |
| Service owner, keyholder and IT | Agree offline key custody, backup access if the holder is unavailable, rotation and emergency retrieval. Plan an authorised isolated restore with representative fictional data, the source unavailable and an approved restart. | [Recovery record](PRODUCTION.md#prepare-independent-recovery) covering unattended signed copies, independently held receipts, at most one hour of lost changes and service restored within four hours. The earlier [5 min 3 s exercise](PRODUCTION.md#isolated-frankfurt-rehearsal) used a disposable key. |
| Service owner and on-call lead | Independent external monitoring remains deferred. Leave this decision open. | An independent host detects missing or invalid copies and a stopped verifier. A test reaches the approved destination and the responder acknowledges and escalates it. |
| Pilot owner and reception | Agree support hours, a fallback arrival sheet and the incident process. Practise a privacy incident and incorrect critical directions. | Named cover, pilot dates, guest contact channel, stop criteria, rollback plan and restart authority recorded privately. |

## Release sequence

1. **Hold now.** Keep production logins, jobs, customer access, real imports and external mail disabled. Continue the separate preview schedules. No decision in this review authorises a production change.
2. **Before a release**, resolve the open checks and record the service owner's decision for the exact build. Any private production verification requiring access needs its own authorisation. Validate the [closed package and recovery procedure](PRODUCTION.md) first. Require signed production receipts for half-hourly and midnight copies and demonstrate independent monitoring before admitting guests.
3. **After separate release and DNS approvals**, validate HTTPS at `opas.kolmekampusta.fi`, Pajulahti routing, signed-out guide access, absence of the map and campus isolation. Check final QR codes on phones before printing. Obtain explicit approval for customer access, real imports and live email separately. Test controlled delivery before wider sending.
4. **During the [Pajulahti pilot](PILOT.md#pajulahden-asiakaspilotti)**, stop on a data leak or critical instructions error. Use the verified fallback, escalate to the owner, contain the problem and verify recovery before an authorised restart. Review incidents, feedback, staff workload, cost and recovery results before any Kisakallio rollout.
