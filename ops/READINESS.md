# Production readiness review

**29 December 2026 · Keep customer access closed at both campuses.** The physical phone rehearsal passed according to the project owner's report. Pajulahti is first in line for a customer pilot. Kisakallio remains on preview until the Pajulahti results have been reviewed and expansion has been approved. The [roadmap](../FUTURE_PLANS.md#pajulahti-launch-progress) tracks implementation separately from these decisions.

**Both campuses are being prepared together.** The owner reported successful builds and rehearsals. The [paired packages](PRODUCTION.md#paired-production-preparation) keep the [closed entry](../scripts/production-entry.js) available for rollback. The separate [candidate](../scripts/production-candidate.js) is for isolated validation. No package has been deployed to either customer environment. Staff will finalise content after technical preparation.

## What was verified

| Check | Pajulahti | Kisakallio |
| --- | --- | --- |
| Customer environment | Closed Frankfurt projects, schema 8 and dormant service roles | Closed Frankfurt projects, schema 8 and dormant service roles |
| Production storage | Empty private Frankfurt Blob and EU recovery bucket | Separate empty private Frankfurt Blob and EU recovery bucket |
| Protected guide | [Readiness dashboard](https://pajulahti-guide-stg-1228.vercel.app/admin/readiness) · `bd818ca` | [Readiness dashboard](https://kisakallio-guide-stg-1228.vercel.app/admin/readiness) · `bd818ca` |
| Hosted translation rehearsal | Passed at 360 px with the 09:00 example | Passed at 390 px with the original 11:00 example |
| Preview database | Schema 8, zero enabled staff, zero non-local invitations | Schema 8, zero enabled staff, zero non-local invitations |
| 18:00 UTC preview jobs | Outbox HTTP 200, signed OIDC backup of 18 tables and one image | Outbox HTTP 200, signed OIDC backup of 18 tables and zero images |
| Private temporary original | Present, expiry 30 Dec 2026 at 00:00 UTC | Present, expiry 31 Dec 2026 at 00:00 UTC |
| Neon usage on 29 Dec, 00:00–17:00 UTC | 1.430 CU-hours | 1.491 CU-hours |
| Monthly AI Gateway limit | $25 active | $25 active |

The [hosted tests](https://github.com/HomeTeamHeroes/3k-guests/pull/38) used fictional text. English and Swedish suggestions could be accepted separately. Equivalent clock formats passed, while changed hours, minutes, AM/PM and added quantities raised warnings. The original drafts and guest guides were unchanged. Both temporary editors were disabled and the revoked Vercel keys failed. The database review found no remaining sessions or credentials for those test accounts. The physical rehearsal report covers the overall result. Keep any role-specific exceptions and sign-offs in the private pilot record.

**Production isolation.** All six guide, outbox and backup projects required Vercel sign-in on every URL. None had a deployment, Git connection, customer domain, automation key, environment variable or schedule. Independent reads verified both [database installations](PRODUCTION.md#paired-production-preparation). The private Frankfurt Blob stores were empty and unconnected. The EU production recovery buckets were empty at setup. Preview backups protect preview data only.

**Preview settings and recovery.** All six projects passed the [paired comparison](STAGING.md#matching-campus-settings). Both private Frankfurt Blob stores were attached to their own guide and backup projects. Signed backup histories and manifests verified through the 18:00 UTC slot. Both preview databases use PostgreSQL 18, 0.25 CU, a five-minute idle timeout and seven days of restore history. Each closed production database reports one day of restore history. IT and the privacy owner should decide whether that window is sufficient alongside off-site recovery. The [different managed maintenance windows](RECOVERY.md#paired-storage-and-renewal-review) remain unchanged. Review preview renewals by 26 February 2027.

The earlier Cloudflare API request returned 403. The signed-in dashboard confirmed EU Standard storage on all four recovery buckets, with public development URLs disabled, no custom domains, no CORS policy and no bucket locks. A subsequent API check confirmed these settings on both empty production buckets. The sole lifecycle rule aborts incomplete uploads after seven days. It does not expire completed backups or the temporary image originals in Blob.

**Recovery preparation.** Both campuses passed [isolated recovery and restart checks](PRODUCTION.md#paired-recovery-safeguards) with the source offline and disposable keys. No production recovery point exists yet. The owner still needs to approve custody, retention and activation, then verify recovery from a scheduled copy and authorise a restart. Independent monitoring remains deferred.

**Log sample.** A four-hour request metadata sample from each active guide included 111 requests, 38 of them API calls. Neither sample showed HTTP 5xx responses or matches for the tested email, rehearsal login, credential, query token or survey-answer patterns. This sampling leaves provider retention, redaction, support access and exports unverified.

## Decisions before customer use

Keep the approver, decision, date, evidence and next review in the organisation's controlled record for each campus. Keep credentials, names, personal data and the recovery inventory out of Git.

| Responsible role | Open work | Evidence needed to close |
| --- | --- | --- |
| Reception, local content owner and publisher | Resolve the [33 deferred guide questions](CONTENT_REVIEW.md) in the admin panel. Review Pajulahti's 14 items, Kisakallio's 13 and the six shared questions for each site. Confirm key collection, emergency guidance and accessible routes locally. | Dated approval of each campus's final Finnish, English and Finland Swedish guide, image rights, credits and publication version. |
| Staff lead and IT | Confirm named MFA users and separate editing, publishing and export grants. Review reset identity checks, shared-device sign-out, campus network limits and mixed campaigns. | Approved roster, role-specific exceptions resolved and [access checks](SECURITY.md#pilot-access-checks) recorded. Do not reuse rehearsal logins. |
| Privacy owner | Review purposes, data minimisation, minors, notices, legal basis, impact assessment, contracts, subprocessors, locations, transfers and log handling. Include AI translation inputs and proposed mail delivery. | [Privacy decisions](SECURITY.md#decisions-for-the-pajulahti-pilot) and retention periods for live records, history, logs, exports and backups. Test deletion and reconciliation after restore before enabling deletion rules or retention locks. |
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
