# Modernization plan

**Option B · 31 December 2026 · Phase 1C · Awaiting user review**

Preserve all supported workflows, interfaces and branding. Simplify packaging and selected application code, strengthen authorization, data integrity and recovery, and measure performance and operating costs before a controlled launch. Keep the existing stack. Require a measurable benefit before adding a major dependency or changing architecture. [Functionality preservation matrix](tests/PRESERVATION.md) tracks behavior and acceptance gaps. [FUTURE_PLANS.md](FUTURE_PLANS.md) owns product milestones.

## Review record and next action

- The independent audit covered [9f3a697](https://github.com/HomeTeamHeroes/3k-guests/tree/9f3a697). At intake local and remote `review` matched it. [PR 50](https://github.com/HomeTeamHeroes/3k-guests/pull/50) merged as `ff34394` with the same tree. Both [original CI jobs](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52788736589) passed. Local review fast-forwarded to that merge before committing.
- **1A · Completed.** [PR 51](https://github.com/HomeTeamHeroes/3k-guests/pull/51) delivered the baseline and [reimport cases](https://github.com/HomeTeamHeroes/3k-guests/commit/8d1e757). Approved head `cdf960e` merged as `1f7e71c` with the same tree. Verified the public sample. Local review fast-forwarded to that merge before 1B.
- **1B · Completed.** [PR 52](https://github.com/HomeTeamHeroes/3k-guests/pull/52) delivered the shared removal safeguard. Approved head `388be1c` merged as `7a27ea4` with the same tree. Verified the public sample, retained review and fast-forwarded locally before 1C.
- **1C · Awaiting user review.** [Shared confirmation fix and tests](https://github.com/HomeTeamHeroes/3k-guests/commit/2bd23da) plus updated guidance. Both protected guides require the same app update. No change to grants, deployed schema, workers, customer access or UI.
- Use the [review PR](https://github.com/HomeTeamHeroes/3k-guests/pulls?q=is%3Apr+head%3Areview+base%3Amain) for the exact combined head, checks and review evidence. Follow [AGENTS.md](AGENTS.md) for each package. Verify the [protected phone preview](https://3k-guests-git-review-jussi-saarinens-projects.vercel.app/) and wait for explicit approval of that SHA. Revisions require fresh approval. At the next update record the approved head and verified merge before moving on.
- **Next after approval** is 1D. Review 1C with an existing fictional account on [Pajulahti](https://pajulahti-guide-stg-1228.vercel.app/) and [Kisakallio](https://kisakallio-guide-stg-1228.vercel.app/). Check both campuses in Klubi history and only the current campus under Used coupons. Reload and compare titles and times. Exercise concurrent confirmations and interruptions only in disposable tests. The root demo keeps separate browser history.

### Concurrent coupon redemption

**Reproduced on the 1B tree.** [Campus commit](postgres/store.js) releases the offer lock before [shared commit](postgres/shared.js). Two requests can both see no prior receipt. The shared primary key preserved one row, but the second caller received HTTP 400 on both campuses. In the baseline run an immediate retry after an interrupted reply also returned 400 on Kisakallio.

**1C safeguard.** Only [shared member confirmations](coupons.js) handle a conflict on the exact campus, member and coupon. After waiting, the server checks the session and eligibility again and reads the committed snapshot in a fresh statement. An authorized duplicate receives the original receipt with `alreadyUsed: true`. No overwrite, automatic retry or extra query for a successful first use. Stay receipts and local membership rules remain unchanged.

- **Evidence.** The [paired regression](tests/shared-redemption.js) holds the shared commit in a disposable database, observes PostgreSQL lock waits and sends real HTTP requests to the packaged guides. The test trigger never enters a deployment.
- **Local results.** PostgreSQL 18.7 passed 23/23 across shared, coupon and staging tests. SQLite coupon and preview policy tests passed 7/7. Each campus passed four new cases. Two eligible phones received one new receipt and one exact replay. A lost reply recovered on retry. The waiting caller received 409 after the other campus removed eligibility and 401 after logout. Eight original receipts survived offer edits and removal, with matching campus histories, no coupon codes and zero local receipt copies.
- **Boundary.** A disconnected client can still miss a committed result. Check history before acting again. Failed commits, a concurrent rollback with eligibility changes, multiple network failures and coordination of other writes remain in 5A–B and 5D.
- **Rollback.** Revert the handler through paired review and retain all receipts. The old version can again return 400 on a duplicate. No database rollback.

### Shared member removal

**Before 1B.** The staff confirmation described a local action. Either host could remove a reception-code member globally. A disposable experiment took one membership, two sessions, two legacy mappings and two receipts to zero through [cascades](postgres/shared.sql). The new test reproduced HTTP 200 on Pajulahti and loss of the Kisakallio session. No hosted deletion was attempted.

**1B safeguard.** [Reception removal](coupons.js) now stays on the campus transaction and refuses shared storage before looking up an ID. The [staff screen](src/CouponAdmin.jsx) explains the restriction and retains tag editing and code replacement. The dashboard identifies the shared store independently of mail. Failed initial loading keeps lookup unavailable until scope is known.

- **Local evidence.** The closed build passed. On disposable PostgreSQL 18.7, 22/22 checks passed across `shared-postgres.js`, `staging-postgres.js`, `staff-postgres.js`, `coupons.test.js` and `pilot-phone.js`. For both member types, both hosts returned 403 even for a forged local flag or missing ID. Both guest sessions and mappings, profile, withdrawal history and original receipts survived. Equal coupon numbers retained different titles, benefits and times. Local managed refusal stays 409. Phone fixtures simulated the shared dashboard flag at 360 px in FI and EN. SQLite coupon and preview policy checks passed 7/7. `npm run test:phone` passed 1/1.
- **Remaining risk.** The [runtime grant template](postgres/shared-grants.sql) still permits direct member deletion. Review narrower database permissions and [shared erasure decisions](ops/SHARED_KLUBI.md#shared-membership-removal) in 4B. This safeguard preserves existing data and cannot recover earlier losses.
- **Rollback.** Revert the affected changes through review on both guides. Keep the server refusal in place or fence shared removal before serving older code. No database rollback.

## Architecture and release boundaries

- In each operational environment keep **Pajulahti operations + Kisakallio operations + one Klubi and staff authority**. Keep campus drafts, publication and undo history, programmes, activities, stays, private data, surveys, offer definitions, files, service credentials and recovery histories independent. Apply and verify [paired settings](ops/STAGING.md#matching-campus-settings) together.
- One membership ID, verified email, profile, account status and optional marketing preference follow the person. Preserve consent and withdrawal history, benefit and receipt origin and eligibility rules. One personal staff login and MFA enrollment, explicit campus grants, separate host sessions and central revocation. Keep [administrator limits and transition checks](ops/SHARED_KLUBI.md). No credentials or real data across environments, no writable roster fallback after adoption.
- Keep local, disposable test, sample, interactive demo, staging and customer surfaces isolated. Follow the [paired staging procedure](ops/STAGING.md#publish-a-reviewed-app-change) for applicable app changes. Each package needs tests, rollback and review. GitHub settings, customer deployment, DNS, access, imports, mail, resource changes and deletions require separate decisions. Preserve the closed entry and existing evidence.

## Rechecked baseline

These are pre-package observations for this project family. Counts and byte sizes are measurements. Capacity and savings require separate evidence.

| Area | Observed on 30 December |
| --- | --- |
| Source and dependencies | 350 tracked files, 43 JS test/fixture files including 21 `*.test.js`, nine build scripts and 37 npm commands. Node 24.19.0, Vite 7.3.8, 20 runtime and five development dependencies, 295 non-root lock records. Root and proof npm advisory checks each returned zero at check time. |
| Releases | Root sample `ff34394`, protected root `9f3a697`. GitHub effective branch rules returned only **Guestbook tests** for main and no rule for review. [Review CI](.github/workflows/review.yml) runs both jobs. Interactive phone and arrival-load scripts are absent. Review and proof actions are SHA-pinned. Disabled Pages uses tags. |
| Vercel | 17 projects including root, isolated proof, nine ready staging services in Frankfurt and six protected customer targets with no deployments returned. Both guides `9f3a697`, outboxes `b640111`, writers `288d85a`, verifiers `6d9753a`, shared mail `fc69be4`. Core pairs passed `npm run preview:check`. Separately checked verifier and mail schedules, protection and environment target scopes. |
| Schedule | Six staging schedules. Per campus, 48 outbox runs, 48 writer runs and 288 verifier runs daily give **768 expected triggers/day** together. Mail is on demand. Actual successful runs and receipt continuity were not measured here. |
| Neon | Six PostgreSQL 18 projects, seven branches including shared restore rehearsal and isolated proof. Three staging authorities and two closed customer databases. Active non-proof endpoint settings matched at 0.25 CU, 300 s idle, seven days of project history. Shared daily snapshot schedule at 03 UTC with seven-day retention. No shared customer project identified. |
| Parity and unknowns | Provider-assigned Neon maintenance windows differ within both pairs as recorded in [recovery](ops/RECOVERY.md#paired-storage-and-renewal-review) and [production](ops/PRODUCTION.md#paired-production-preparation). Both customer projects default **new** endpoints to 1 CU and timeout 0. Four private Frankfurt Blob stores reported available. Original expiry, credential values, live grants, provider policies, automatic snapshots and actual delivery remain unverified. R2 metadata returned 403. Four EU archives are documented only. |
| Usage | Rechecked 29 Dec 16 UTC to 30 Dec 16 UTC, end exclusive. Neon staging compute was 1.999 CU-hours for Pajulahti and 1.933 for Kisakallio (24 hourly rows each), shared 0.325 (two rows). See [matched preview day](ops/ARRIVAL_LOAD.md#matched-preview-day) for earlier partial costs. No full bill or savings claim. |

### Build and load measurements

Local Vite output from `npm run build:production` and `npm run test:phone`. Gzip totals sum individual files including lazy chunks. Times are single build observations under variable workstation load.

| Mode | Entry JS bytes raw / gzip | Total JS / CSS gzip bytes | Vite time |
| --- | ---: | ---: | ---: |
| Full local | 334,004 / 108,072 | 185,527 / 31,994 | 5.13 s |
| Pilot | 333,678 / 107,961 | 179,832 / 30,205 | 5.88 s |
| Static root | 300,417 / 96,764 | 109,330 / 26,601 | 5.20 s |
| Interactive app | 330,369 / 106,816 | 215,845 / 34,335 | 6.47 s |

- Interactive total includes launcher (4,171 / 2,041 bytes). Full and pilot each emit **344,492 font bytes**. The audited 205,812 counted WOFF2 alone and omitted 138,680 WOFF bytes. Emitted bytes differ from browser transfer.
- Standalone builds use two Vite passes. Of 66 public files (6,161,368 bytes), the three SVGs taken from the full build match their sources (11,262 bytes). Potential intermediate copying avoided is 6,150,106 bytes. Writer dependency traversal including optional dependencies but excluding peers and platform pruning gives 166 records with Express and 101 without. Neither change has shipped.
- [Arrival-load](tests/arrival-load.js) passed locally on PostgreSQL 18.7. Twelve clients and 120 fictional stays per campus, 600 timed requests each. Guide / four-request stay p95 was 176 / 160 ms for Pajulahti and 129 / 314 ms for Kisakallio. Sequential warm trials, simulated storage failure and recovery, campus-local candidate. No hosted capacity inference.
- [Programme](src/Programme.jsx) and [wallet](src/CouponWallet.jsx) refresh about once per minute each. 100 foreground home tabs per campus imply roughly 400 reads/minute before other activity. Measure both campuses together before optimizing.

### Local tests for 1A

- The original shared fixture passed at baseline. It previewed a duplicate without confirming a repeat after withdrawal. [Shared PostgreSQL](tests/shared-postgres.js) now adds two named cases, four confirmed skips and two rejected stale confirmations. Both guests and reception see the same member ID and withdrawn preference. The stored profile and consent events remain unchanged on replay. The fixture discards any inherited staging mail identity token.
- `npm run verify` passed 168 with one optional capture skipped. That capture passed separately with 40 full-guide mobile views. The local public Vercel build omitted the demo and mail gallery, with 31/31 root sample tests passing. `npm run test:phone` passed 1/1. The [visual procedure](tests/PRESERVATION.md#visual-reference-procedure) produced another 24 sample screenshots in Chrome 159 with zero horizontal overflow or unexpected requests. Automated pixel comparisons and physical device review remain open.
- On fresh loopback PostgreSQL 18.7, the serial `test:postgres` selection passed 99/99 including both new cases, `test:pilot-phone` passed 2/2 and `customer-rehearsal.js` passed 2/2. Windows denied final directory cleanup after the server stopped. The disposable directory was removed separately. These suites overlap and should be compared by command.

## Findings that drive the work

| Audit area | Evidence checked against this tree | Packages |
| --- | --- | --- |
| Identity and privacy | [Shared adapter](postgres/shared.js) accepts test/staging, returns the local store if both settings are absent and checks only its own binding. [Production profile](scripts/production-profile.js) is local. [Member routes](coupons.js) depend on simulated inbox capability. Review global deletion above. | 1B, 4A–C |
| Consistency | [1C](#concurrent-coupon-redemption) reproduced the gap between the campus and shared commits. [Staff activity](postgres/staff.js) records an authorized attempt. Other multi-database outcomes still require reconciliation. | 1C, 5A–B |
| Recovery | [Campus backup](postgres/recovery.js) covers 18 application tables and eight sequences, outside the shared schema. Rewinding a numeric coupon sequence could reuse an ID held in newer shared history. No independent shared recovery proof. | 6A–C |
| Guest and editor behavior | Reproduced [meal selection](src/Guestbook.jsx) choosing lunch before breakfast at 07:00 when lunch was listed first. [Programme](surveys.js) and coupon draft saves lack a prior-version check. Logout, survey errors, storage denial and clock changes need failure tests. | 1D–E, 5C–E |
| Simplification | [Packaging](scripts/build-staging.js) repeats manifests and [campus pinning](scripts/package-campus.js) edits source text. Wallet and [staff lookup](klubiMembers.js) repeat receipt summaries. [Campus readiness](lifecycle.js) can succeed without opening the lazy shared connection. [Campus outbox](postgres/outbox.js) does not clean shared challenges. | 3A–B, 7A, 9B, 10A |

## Work packages

Estimates are engineering days per row, excluding approval, provider and observation delays. Split larger rows at each independently testable boundary. Run the relevant matrix rows before and after each change. Keep previous compatible artifacts and original evidence. Revert code through review. For data changes, pause affected writes and reconcile accepted outcomes before rollback. Never restore withdrawn consent or reopen retired rosters.

| Phase and package | Depends on | Risk · days | Acceptance for review | Status |
| --- | --- | --- | --- | --- |
| 1A Baseline and reimports | Audited tree | Low · 1–2 | Matrix, measurements and paired confirmed replays preserve one ID and withdrawal | Completed |
| 1B Removal scope | 1A | High · 1–2 | Refuse shared removal on both hosts for both member types. Preserve original receipts and local rules. Check FI/EN staff controls. | Completed |
| 1C Shared benefits | 1A | Medium · 1–2 | Real API, equal campus-local offer numbers, exact receipts, lost replies and controlled simultaneous confirmations. Record any failure without relaxing assertions. | Awaiting user review |
| 1D Shared lifecycle | 1A | Medium · 2–3 | Race registration and imports, verify old address denial, recovery, consent, revocation, every grant and interrupted handoffs in both directions. | Planned |
| 1E Visual and failure contracts | 1A | Low · 2–4 | Repeatable paired screenshots, staff roles, assistive checks, local map, public and interactive boundaries, interruption and clock fixtures. | Planned |
| 2A Review CI | 1A | Low · 1–2 | Exercise phone demo and isolated load at appropriate triggers. Review action pins, Pages and proof, PR source, changed head and staging authorization. | Planned |
| 2B Remote rules | 2A + owner | Medium · 1 | Separate authorization. Prove a failing PostgreSQL job prevents merging, require both jobs and PR, protect review and retain human SHA approval. | Blocked |
| 3A Pilot-only packaging | 1E | Low · 1 | One standalone compilation. Compare clean and stale builds, SVGs, files, checksums, branding, routes and exclusions. Keep both local passes and demo outputs. | Planned |
| 3B Package generation | 3A | Medium · 2–4 | Share manifest and lock checks, validate campus config without text replacement, verify every isolated import tree and forbidden-file list, including worker Node and Git defaults. | Planned |
| 4A Bindings and capabilities | 1D | High · 3–5 | Isolated candidate with both campus bindings and independent identity, import and mail controls. Missing or wrong authority fails closed. Keep the separate closed entry intact. | Planned |
| 4B Staff and privacy | 1B, 4A | High · 3–5 | One MFA, central revocation, grants, scoped operator actions, impact preview, audit, holds, consent and authorized erasure. No privilege expansion. | Planned |
| 4C Reconciliation | 4B, 5A, 6B | High · 3–5 | Rehearse frozen-source mapping twice, stop conflicts, compare receipts and withdrawals, prove rollback with both old rosters fenced. No hosted switch. | Planned |
| 5A Durable outcomes | 1C–D | High · 3–6 | Persist operation ID and outcome with local writes. Inject failures around each commit. Reconcile audit, retrieve status and safely deduplicate retries without a distributed coordinator. | Planned |
| 5B Redemption | 1C, 5A | High · 1–3 | Race first use, eligibility change and disconnect. One authorized receipt and an unambiguous recovery path. | Planned |
| 5C Staff conflicts | 1E | Medium · 2–4 | Two open programme or coupon drafts cannot silently overwrite one another. Keep separate publication checks. | Planned |
| 5D Interrupted requests | 1E, 5A | High · 2–4 | Test failed checkout, login, logout, survey, storage and reconnect. Mask private state, reconcile pending writes and handle temporary files. | Planned |
| 5E Time and accessibility | 1E | Medium · 1–3 | Agree meal priority, Helsinki DST and overnight semantics. Test calendars, notices, keyboard and denied preferences. Review visible fixes individually. | Planned |
| 6A Recovery boundaries | 4A | High · 3–5 | Independent encrypted shared copies, media, receipts, retention, verified upload expiry and offline alternate custody. Preserve both campus histories. | Planned |
| 6B Restore skew | 6A, 4B, 5B | High · 2–4 | Restore all three with sources offline in both time orders. Prevent ID reuse, reconcile erasures, withdrawals and receipts. Revoke inherited access and verify fences. | Planned |
| 6C Detection and restart | 6B | High · 2–3 | Acknowledge missed writer and stopped verifier externally. Timed isolated drill through authorized restart with ≤1 h loss and ≤4 h restoration. | Planned |
| 7A Focused extraction | Relevant phase 1 tests | Medium · 1–3 | Share the receipt summary projection. Keep full local wallet fields distinct. Compare both hosts, roles and historical records. | Planned |
| 7B Feature cleanup | 1E, 5C–E | Medium · 3–6 per slice | Separate editor state, route setup, pure rules or structured schedule fields only with matching UI, middleware, SQL and legacy fixtures. Review CSS and dependencies by reachability. | Planned |
| 8A Mixed measurement | 1C–E | Medium · 2–4 | Concurrent fictional arrivals and edits at both campuses, cold and warm. Measure requests, mobile images, latency percentiles, query plans, pools, errors, backlog, storage and matched costs. | Planned |
| 8B Read efficiency | 8A | Medium · 1–3 | Compare coalesced same-viewer reads, existence check and member history index. Keep binding checks, minute boundaries, foreground freshness, privacy and revocation. | Planned |
| 9A Writer isolation | 3B, 6A | Medium · 1–2 | Separate media reads from upload routing. Confirm actual dependencies, fallback reads and complete encrypted restores before dropping Express from writers. | Planned |
| 9B Job contracts | 3B, 5A | Medium · 2–4 | Share schedule and error checks. Verify least privilege, leases, bounded retries, shared expiry ownership and independent failure detection. Keep deployment boundaries. | Planned |
| 10A Private health CLI | 1A, 6C for alert evidence | Low · 2–4 | Extend read-only checks to nine services and three authorities. Compare readiness, DB, config, SHA, backups, verification, outbox, auth, mail, failures and costs. Missing evidence stays unknown. Distinguish probe failure, avoid waking DBs and redact all identities and secrets. | Planned |
| 11A Historical inventory | 3B, 7B, 10A | Low · 1–2 | Classify every proof, branch, experimental UI, deployment, dependency, script and procedure. Record owners, consumers and consequences. No deletion. | Planned |
| 12A Independent audit | Approved implementation | High · 3–5 | Repeat independent review, diagrams, inventories and scorecard with functionality, code, security, test, build, performance, cost and recovery comparisons. List changed behavior, unknowns and release blockers. | Planned |

For 11A, use **Required**, **Required occasionally**, **Experimental**, **Historical reference**, **Potentially removable**, **Confirmed obsolete**. Initially retain all supported modes and recovery tools. Treat the proof as experimental, the [design archive](design-archive/) as historical and the extra restore branch as pending evidence review.

For 12A, compare against the original directional scores out of ten. Architecture, code quality, security and performance started at 7, functionality and testing at 8, reliability and maintainability at 6, simplicity at 5 and operational readiness at 4. Target 9 in each category except simplicity at 8. Require comparable measurements, diagrams, updated component, database and worker inventories, and independent review before rescoring.

**Open decisions.** Resolve shared removal and retention, migration conflicts, authority provisioning, recovery custody, independent alerts, latency and budget thresholds, staff permissions and [33 content questions](ops/CONTENT_REVIEW.md). Follow [readiness gates](ops/READINESS.md#decisions-before-customer-use) and [closed production procedures](ops/PRODUCTION.md). The earlier [hosting plan](PRODUCTION_HOSTING.md) predates the closed content transfer. Use the dated operations record for current state. No launch or score increase is inferred from this baseline.
