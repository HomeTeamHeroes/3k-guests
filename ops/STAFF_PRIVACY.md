# Staff access and privacy rehearsal

**Pajulahti and Kisakallio remain closed.** Use [one named staff identity with explicit campus grants](SHARED_KLUBI.md#staging-administrator). Keep campus approvals, exports and operational recovery records separate. The exercise below describes the earlier campus-local model. The exercise below used fictional people and disposable keys. No production staff accounts were created.

## Results on 30 December 2026

Both paired cases and all 13 supporting staff, security and recovery tests passed on disposable PostgreSQL 18. The first paired run used an incomplete fictional rating and export returned 404. The next run reached the restore step without the test cluster setting. Completing the fictional rating and shutting down the local app before restoring resolved both fixture errors.

| Paired check | Pajulahti | Kisakallio |
| --- | --- | --- |
| Five role accounts | Five sign-ins without MFA rejected, five enrolled | Five sign-ins without MFA rejected, five enrolled |
| Access after disabling accounts | All five sessions rejected | All five sessions rejected |
| Other campus's survey endpoint | HTTP 404 for all roles | HTTP 404 for all roles |
| Campaign export | Numeric ratings only, email request rejected | Numeric ratings only, email request rejected |
| Encrypted restore | 18 tables, five disabled accounts, no staff sessions | 18 tables, five disabled accounts, no staff sessions |
| Erasure reconciliation | Old confirmation refused, fresh review passed | Old confirmation refused, fresh review passed |

Each case started with three stays. Reception removed one, leaving its detached response. The encrypted snapshot preceded the subsequent erasures. The operator applied the same scopes on the source and, after a fresh review, on the restored copy. A response expiring one millisecond before Helsinki midnight was removed. The stay and invitation exactly at their respective cutoffs survived. A separate membership decision removed the membership. Checks found no outstanding stay tags, activity plans, guest or member sessions or coupon receipts for the erased records.

## Private roster template

Copy this blank row into the organisation's controlled system before entering names. Record one row per identity and campus grant. Reference the same identity for both campuses. Record the approved actions for the designated staging administrator. Keep setup codes, passwords, enrolment images and authenticator secrets out of the roster.

| Campus and environment | Named person and account | Role and business need | Approver and date | MFA enrolment and access test | Review or end date | Reset or revocation evidence |
| --- | --- | --- | --- | --- | --- | --- |
| | | | | | | |

| Role | Exercise with fictional records | Verify denial |
| --- | --- | --- |
| Reception | Import a stay and retrieve one code after matching the email and stay | Campaign changes, publishing and export |
| Editor | Save a guide draft | Guest lookup, campaign changes, publishing and export |
| Marketing | Review the draft, preview a local campaign and check audience counts | Individual stay lookup, publishing and export |
| Publisher | Review and release the exact saved version | Editing, guest lookup, campaign changes and export |
| Export lead | Export numeric ratings for one campaign | Email fields, guest lookup, campaign changes and publishing |

1. The staff lead confirms the purpose of each grant and names publishers and export leads separately. Record the approved campaign, destination and disposal date for each export. A lead can select a campaign by ID. The role itself does not enforce a separate allowlist of campaigns per person.
2. IT verifies the person's identity privately before enrolment or a reset. Agree who performs that check and how to escalate a lost phone. Deliver enrolment material individually. The [campus-local staff procedure](../postgres/README.md#staff-access) applies only to the existing isolated rehearsal. Do not use it to create duplicate identities for shared access.
3. Before access approval, staff and IT check the permitted action, a denied request, sign-out on a shared device and a reset. Confirm that old sessions fail. Check the campus network with several staff signing in together. Record exceptions and results without guest details.
4. On departure or role change, revoke the old grant. Check an already-open session, outstanding exports and the account's status. Record who verified the result and when.

**Production administration remains inactive.** The [staff CLI](../scripts/staff.js) uses the [test and staging store](../postgres/store.js). The [privacy CLI](../scripts/privacy.js) accepts staging only. Keep those restrictions. Both [hosted rehearsals](PRODUCTION_ADMIN.md#hosted-rehearsal) verified scoped grants and revocation with fictional records. Confirm the named participants, separate credential delivery and independent audit storage before authorising any live case. Keep owner credentials out of the web and worker processes.

## Erasure and recovery procedure

The privacy owner must decide [retention, access and holds by purpose](SECURITY.md#data-owner-decisions) for each campus. The test dates below have no policy significance. Automatic deletion of live records remains off.

1. Record each approved correction, erasure or hold independently of the archive. Keep the minimum private references needed to identify the original record and any linked invitations, memberships and exports. Record campus, scope, decision, effective time in UTC, approver, responsible operator and verification status.
2. Distinguish ordinary reception removal from an erasure request. Removing a stay detaches its invitations and can leave historical answers. Membership is separate. Before removing anything, identify linked records, export copies, outstanding deliveries and any required suppression decision.
3. On an isolated restore, keep the application, staff access, mail and scheduled jobs off. Verify the source snapshot and new target. Compare the independent log with the restored records. Resolve holds and uncertain deliveries before applying later decisions. Check exact records and dates on the restored target. Never replay a previous deletion confirmation.
4. Use the [reviewed staging procedure](SECURITY.md#rehearse-erasure) only on staging. Review the counts and selected records for each scope and obtain approval before applying. Recheck detached answers by invitation ID, tags, activity plans, coupon receipts, sessions, exports and external copies. Confirm unaffected records remain. Keep unresolved cases closed and record the verifier and time before any restart decision.

## Reproducible checks

Use the [disposable PostgreSQL setup](../postgres/README.md#run-the-contracts) with a loopback cluster and Node 24. Run from the repository root.

```sh
node --test --test-concurrency=1 tests/staff-privacy.js
node --test --test-concurrency=1 tests/staff-postgres.js tests/security-postgres.js tests/recovery-postgres.js
```

The [paired test](../tests/staff-privacy.js) uses a separate test database and loopback HTTP service per campus. It pauses the outbox and stores the encrypted archive in memory. It exercises application permissions with a restricted runtime and uses the disposable database owner for fixtures and operator calls. It does not certify production operator grants, human identity checks, hosted ingress or provider retention.
