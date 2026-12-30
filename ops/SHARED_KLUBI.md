# One Klubi membership and one staff sign-in

Pajulahti and Kisakallio use one Klubi database per environment as the source of truth. This is the [project rule](../AGENTS.md#shared-klubi-and-staff-access). The current schema 8 guides still store accounts locally. Changing the rules does not migrate those records or activate staff access.

## What follows the person

| Record | Shared between campuses | Campus boundary |
| --- | --- | --- |
| Member | Stable ID, verified email and changes, name, optional marketing preference and its history, account status | A stay or programme enrolment never grants access to the other campus. |
| Benefits | The member's history retains the originating campus and original receipt details. | Evaluate the offer's location, validity and use limits. Two local coupon numbers can refer to unrelated offers. |
| Staff | One named identity, one password and one MFA enrolment. Check both the campus grant and the requested action on every protected operation. | Each guide still serves only its own campus. Use separate host sessions. Disabling an identity revokes access on both. |
| Campus operations | Only references needed for membership and benefit eligibility | Keep stays, private programmes, surveys, content, media, service credentials and backups under their campus controls. |

Keep customer and staff identities distinct. Klubi registration, a matching email domain or a customer verification code never grants staff access. Do not copy authentication secrets, session cookies or staff account rows between campus databases.

## Staging administrator

Assign the designated work identity these permissions **on both campuses**. Keep the actual email and enrolment material in the private access process. The personal test mailbox is for Klubi only.

| Allow | Keep outside this grant |
| --- | --- |
| Reception, member lookup, API and CSV imports, verified email changes | Bulk exports, staff provisioning and changes to other people's grants |
| Edit and preview guide content, publish a reviewed revision | Production, deployment controls, database ownership and secrets |

Existing reception, editor and publisher accounts retain their current permissions. Record the actor, action, campus, timestamp and affected record for changes. Verify that changing the destination in a request cannot switch the authorised campus. Revoking just one campus grant must leave the other campus usable.

## Transition checks

1. **Inventory both sources.** Use the [paired checks](STAGING.md#matching-campus-settings). Take independent recoverable checkpoints and reconcile member, receipt and active staff counts. Test the migration on disposable copies first. Keep real contacts, MFA material and record-level reconciliation outside Git.
2. **Map identities.** Give each source pair of campus and local member ID a durable mapping to a shared ID. Preserve both mappings for a confirmed match. A local number is never proof of a match. Resolve email or external ID conflicts before linking. Never reactivate an unverified, suspended or retired identity through import.
3. **Preserve history.** Translate receipt ownership through the mapping. Retain the campus, local coupon identifier, original title, benefit and timestamp. Check for orphaned receipts and rerun the import to verify idempotence. Preserve withdrawals and leave missing or disputed permission off. A changed email requires fresh verification and a new marketing choice.
4. **Enrol staff once.** Verify the work identity privately. Grant only the approved capabilities for each campus. Test one MFA enrolment and both sign-ins. Reject password-only attempts, reused codes and unauthorised actions. Retire old sessions and do not reactivate rehearsal accounts.
5. **Switch together.** Pause both sources for the final reconciliation. Verify the shared backup and its restore independently of the two campus restores. Point both guides at the same authority with separately scoped service credentials. If either fails, keep writes paused, reconcile any accepted changes, and restore both to a consistent checkpoint before reopening. Never fall back to two writable member lists.

## Phone acceptance

Run in both directions on the protected guides, using fictional data and simulated codes. The static demo cannot verify shared state.

- Register on one campus with marketing unchecked. Verify on the other and expect the same member ID without a second signup. Concurrent signup must create one membership.
- Import through the API on one campus. Preview the same records by CSV on the other. Expect skips, no duplicate members and no reinstated marketing consent. Conflicting identifiers must block the batch.
- Change an email at reception. Both old sessions must end. Verify the new address on the other campus and check the same ID, receipts and marketing status. The previous address must no longer open that membership.
- Redeem a campus offer and verify its original receipt and use limit. Check that unrelated local offers, stays and surveys remain isolated.
- Sign in as the designated administrator on each guide. Test a Klubi lookup and import, save a fictional content change, preview it and publish the reviewed revision. Restore the original content. Verify export denial, ordinary reception publishing denial and revocation on both guides.
