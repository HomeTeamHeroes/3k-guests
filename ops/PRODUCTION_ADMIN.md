# Restricted production administration

**Rehearsal only.** Neither campus has an installed administration routine, operator login or production staff account from this exercise. Customer access, production jobs and mail remain closed. Independent monitoring remains deferred. Merging this procedure does not authorise a live case.

## Who approves what

Use a separate case and named operator for each campus and action. Never share credentials, MFA keys, approval records or fingerprints between campuses. Keep the existing [staff and privacy rehearsal tools](STAFF_PRIVACY.md) restricted to their existing environments.

| Participant | Responsibility |
| --- | --- |
| Staff lead | Confirm identity in person or through the approved callback procedure. Check the [roster](STAFF_PRIVACY.md#private-roster-template), business need and role. Recheck lost-device and role-change requests independently. |
| Privacy owner | Identify the specific record in an authorised private view. Resolve retention, legal holds, external copies and any outstanding delivery before authorising erasure. |
| Service owner | Approve the exact release, campus, operation, window and named participants. Confirm a recoverable backup exists before a destructive live change. Keep recovery keys offline. |
| Database administrator | Use a dedicated owner connection on the approved administration host. Check the protected inventory, prepare the one-use role, withhold login until release and seal the case afterwards. |
| Operator and independent verifier | Execute the approved action once. Check the result and loss of access independently. The operator never receives an owner, application, worker or backup credential. |

Record those decisions privately. Human identity, business approval, stopped services and legal holds cannot be inferred from SQL. A fingerprint detects a changed request or selection. It does not prove that a person approved it.

## Permitted cases

The [operator module](../postgres/productionAdmin.js) exposes four owner-side calls. It has no HTTP route, scheduler, automatic connection or deployed entry point. Use a dedicated, idle database owner client with certificate verification, an exact direct endpoint from the protected inventory and a private parameterised runner. Do not copy connection details or request objects into shell history, SQL logs, tickets or CI. The owner uses the module and the operator uses one database function.

Each input requires a new random UUID `ticket`, explicit `campus` (`pajulahti` or `kisakallio`), production database UUID `id`, Neon `project`, `branch` and an `operation`. Verify these independently against the protected record. All calls check the owner and database binding. The operator function rechecks the live project and branch against the stored identity before writing.

| Action | Exact operation fields | Effect |
| --- | --- | --- |
| Add | `action=add`, lower-case `username`, one `role` | Create one named account with one-time setup and MFA. Reject an existing username. |
| Reset or change role | `action=reset`, `username`, one `role` | Revoke every prior session, password, setup code and factor. Re-enable the account for fresh enrolment. A disabled account needs explicit reinstatement approval. |
| Revoke | `action=disable`, `username` | Disable the account and clear all credentials and sessions. No MFA key required. |
| Erase | `action=erase`, `scope` of `stay`, `member` or `survey`, one decimal `record` ID as text, `queuePaused=true`, `holdsCleared=true` | Remove the reviewed record and linked rows. No date ranges, batch selection, retention defaults or arbitrary SQL. |

Roles are `reception`, `editor`, `marketing`, `publisher` and `export-lead`. Keep role changes separate from general resets in the approval record. A stay erasure includes linked invitations, sessions, tags, activity plans and coupon receipts. Detached answers need a separate survey case. A membership case includes its sessions and coupon receipts. A survey case leaves the stay intact. These operations do not erase exports, third-party copies or retained backups.

## Run one case

1. **Prepare the window.** Keep guest traffic, imports and mail closed. For erasure, pause and drain app and worker writes, reconcile sends, check holds and record the independent erasure decision before setting the two acknowledgements. Resolve the specific ID privately. Record any detached or external copies separately.
2. **Review without writing.** Call `reviewAdmin(owner, input)`. Read the counts for every affected table. Check the intended account or record separately. Obtain approval for the exact request, count set and fingerprint. A missing target, conflicting account or claimed delivery stops review.
3. **Issue without activating.** Call `issueAdmin(owner, input, fingerprint, mfaKey)`. Only add and reset take the campus staff MFA encryption key. The DBA must verify that key against the approved configuration independently. The operator never gets this key. The call repeats review, creates an isolated case schema and starts a role with login disabled. The role has no direct guide or approval table grants. Use the returned `login` and `deadline` privately. Never print the returned object.
4. **Release one operator.** After approval, the DBA uses the approved private credential channel for a fresh password and enables login only for this role on the pinned database. Preserve the one-connection limit and password expiry. Check that the role has no memberships, elevated flags or extra grants. Never set credentials in a deployment. The 15-minute window starts at issue. The function checks expiry even for an open session.
5. **Execute once.** On the direct connection with the matching role, use autocommit and read committed isolation. Run only `SELECT <case_schema>.apply_case()` where the schema is the exact generated login. The [restricted function](https://www.postgresql.org/docs/18/sql-createfunction.html#SQL-CREATEFUNCTION-SECURITY) takes no arguments. It checks the binding, locks the case and affected tables, repeats selection and records completion in the same transaction. Stop on contention or a changed review. Never override or automatically retry an uncertain result.
6. **Seal and verify.** Have the operator disconnect. Call `sealAdmin(owner, input)` even for cancellations or a lost response. It removes login and function access and clears staged enrolment fields. A null `applied` means the case did not commit. Preserve the receipt privately. Sealing is separate from cleanup. If a lock prevents sealing, block access, inspect and end only the verified case connection under DBA authority, then retry sealing and check the receipt before any new issue.
7. **Finish and retire.** Verify the business result below. Call `retireAdmin(owner, input)` only after sealing and disconnection. Verify the schema and role are gone and service permissions are unchanged. Retain the receipt and sign-offs separately. If cleanup fails, keep the role sealed and investigate dependencies. Do not use a cascading drop.

### Verify the outcome

- For add or reset, keep the returned `enrollment.code` and authenticator `enrollment.uri` in protected memory until a committed receipt is confirmed. Deliver individually through approved separate channels after the identity check. Never include these in evidence. The setup code expires one hour after issue. Discard unused material. If lost or exposed, disable the account and start a fresh reviewed case. Check password-only rejection, enrolment and the approved role when protected staff sign-in is authorised.
- For reset or disable, verify old sessions fail. On a departure, check external access and outstanding exports. Never restore an old credential to reverse a change.
- For erasure, verify each approved count, unrelated records, exports, holds and downstream actions. Keep an independent reconciliation record for [subsequent restores](STAFF_PRIVACY.md). Do not undo erasure by restoring a database or replay an old fingerprint against a replacement.
- Keep the receipt's case reference, campus, action, counts, deadline and completion time together with private approver, operator, independent verifier and cleanup evidence. Keep staff names and record IDs out of public reports.

## Rehearsal evidence

On 30 December 2026 the [paired test](../tests/production-admin.js) ran through the [production PostgreSQL suite](../tests/production-postgres.js) on local PostgreSQL 18. Each campus used a fresh database, a distinct production identity and application login, fictional records and disposable credentials. The harness simulated the Neon project and branch settings. The owner was a local cluster administrator. No hosted database, real staff device or customer record was used.

| Per campus | Pajulahti | Kisakallio |
| --- | --- | --- |
| Add editor with MFA, reset to reception and disable | Passed | Passed |
| Old sessions rejected after reset and disable | Passed | Passed |
| Direct table access and service-role assumption denied | Passed | Passed |
| Wrong binding, expired case, changed request and repeated execution rejected | Passed | Passed |
| Cancel unused case and revoke access on an open connection | Passed | Passed |
| Active claim and newly linked activity blocked erasure | Passed | Passed |
| Stay, membership and detached survey erased individually, unrelated stay preserved | Passed | Passed |
| Final case roles and schemas removed | Passed | Passed |

The first run exposed an asynchronous assertion error in the test. A subsequent run found an immediate lock conflict when sealing after a rejected call. Sealing now waits up to three seconds for a lock. A timeout requires investigation. All 15 production, runtime and staff privacy checks passed together after the fix.

To repeat, use Node 24, install dependencies, build the packages and follow the [disposable PostgreSQL setup](../postgres/README.md#run-the-contracts). Run `node --test --test-concurrency=1 tests/production-postgres.js tests/production-runtime.js tests/staff-privacy.js` in the disposable shell. The administration tests also run under `npm run test:postgres`. Do not point the fixtures at an existing service.

## Hosted rehearsal

On 30 December 2026, [PR #46](https://github.com/HomeTeamHeroes/3k-guests/pull/46) merged as `c5ba3f8` with the approved `257e6ec` tree. A private runner used that release against two separate, expiring Neon branches in Frankfurt. Each had a fresh PostgreSQL 18 database with schema 8, its own restricted owner and service roles, and fictional fixtures. The runner verified the direct TLS connection, project, branch, environment, database and owner before issuing cases. It never installed the procedure on a default branch.

| Result | Pajulahti | Kisakallio |
| --- | ---: | ---: |
| Cases committed once | 6 | 6 |
| Cases sealed without a change | 4 | 4 |
| Redacted receipts verified | 10 | 10 |
| Approximate case run, excluding branch setup and removal | 64 s | 60 s |
| Temporary branch compute reported at 10:38 UTC | 53 CU-seconds | 51 CU-seconds |

- Each operator could invoke only the approved action. Direct table access and service-role assumption failed. Application credentials could not execute the operator routine. Wrong targets, altered requests and reuse were rejected.
- An editor required MFA. A reset to reception and subsequent disable each invalidated the previous session. The runner discarded the disable response and confirmed the committed result from the owner receipt without retrying. Separate erasures removed a stay, membership and detached survey with the expected linked records. An unrelated stay survived.
- The four uncommitted cases covered cancellation before login, a simulated expired deadline, a binding mismatch in the disposable database and a stale erasure plan after new activity. The expiry simulation did not wait out the full login window.
- Sealing revoked access on an existing connection and prevented reconnection. After disconnection the owner removed the case roles and schemas. Both branches had no remaining rehearsal sessions or enabled rehearsal logins before expiry. Neon subsequently listed only the original branch per project. Both originals matched the preflight data and permission checks, with two guide documents, two publications, zero staff, zero stays and all service logins disabled.

The compute figures are provisional usage for the temporary branches. Confirm the final charge against the provider statement. A second process checked all 20 receipts, including distinct references, release, counts and timing. The encrypted records remain separate by campus on the rehearsal workstation. The encrypted operator and MFA handovers used disposable identities on that same machine.

**Before real use**, verify the named participants and separate delivery channels, transfer the redacted receipts to independently controlled private storage and record sign-off. Recheck the target inventory, grants, expiry and recovery prerequisites for each authorised case. Stop if provider permissions differ. Keep owner access out of service roles and retain all staging restrictions.
