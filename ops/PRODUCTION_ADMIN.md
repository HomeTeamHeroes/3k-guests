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

**Before real use**, rehearse with approval on separate, isolated managed targets using only fictional data. Verify the actual owner's role administration rights, default grants, direct endpoint binding, login expiration, encrypted handover, disconnection and removal. Demonstrate a lost response and cancellation, independently archive a redacted receipt and verify the source stayed unchanged. Record any metered cost. If provider permissions differ, stop and review them. Do not grant the service roles owner access or weaken the staging checks.
