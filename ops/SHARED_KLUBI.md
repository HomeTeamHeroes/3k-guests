# One Klubi membership and one staff sign-in

Pajulahti and Kisakallio use one Klubi database per environment as the source of truth. This is the [project rule](../AGENTS.md#shared-klubi-and-staff-access). The two protected schema 8 guides keep campus operations local. Each uses its own restricted connection to the independent shared database. The public sample, disposable single-campus fixtures and closed production profile are separate.

## What follows the person

| Record | Shared between campuses | Campus boundary |
| --- | --- | --- |
| Member | Stable ID, verified email and changes, name, optional marketing preference and its history, account status | A stay or programme enrolment never grants access to the other campus. |
| Benefits | The member's history retains the originating campus and original receipt details. | Evaluate the offer's location, validity and use limits. Two local coupon numbers can refer to unrelated offers. |
| Staff | One named identity, one password and one MFA enrolment. Check both the campus grant and the requested action on every protected operation. | Each guide still serves only its own campus. Use separate host sessions. Disabling an identity revokes access on both. |
| Campus operations | Only references needed for membership and benefit eligibility | Keep stays, private programmes, surveys, content, media, service credentials and backups under their campus controls. |

Keep customer and staff identities distinct. Klubi registration, a matching email domain or a customer verification code never grants staff access. Do not copy authentication secrets, session cookies or staff account rows between campus databases.

## Shared membership removal

Neither reception nor a staging administrator can remove a shared membership from either guide. The Klubi screen explains this in Finnish and English. Staff can still edit tags and replace a reception code. Replacing a code ends the member's sessions. A direct removal request returns HTTP 403 before checking the ID, including for email accounts. It leaves both campuses' sessions, legacy links, preferences and original receipts intact.

Refer erasure requests to the privacy owner under the [erasure and recovery procedure](STAFF_PRIVACY.md#erasure-and-recovery-procedure). The campus privacy command addresses local records only. Never substitute a shared ID for a campus record ID. Shared erasure authority, holds, retention and restore reconciliation still require a separate decision.

## Staging administrator

Assign the designated work identity these permissions **on both campuses**. Keep the actual email and enrolment material in the private access process. The personal test mailbox is for Klubi only.

| Allow | Keep outside this grant |
| --- | --- |
| Reception, member lookup, API and CSV imports, verified email changes | Bulk exports, staff provisioning and changes to other people's grants |
| Edit and preview guide content, publish a reviewed revision | Production, deployment controls, database ownership and secrets |
| Create and edit unpublished coupons with an explicit campus grant | Coupon deletion, creating or scheduling invitations, campaign editing and guest exports |

Reception can open one existing, ready local test invitation after matching the stay and email. This includes the designated administrator. Only Marketing can create, schedule or cancel campaigns.

Existing reception, editor and publisher accounts retain their current permissions. Record the actor, action, campus, timestamp and affected record for changes. Verify that changing the destination in a request cannot switch the authorised campus. Revoking just one campus grant must leave the other campus usable.

Shared staff activity records authorised attempts. Guide entries distinguish save, restore and publish and identify the document. Numeric export entries identify the requested campaign. Older entries may have a generic guide action or an empty export subject. A rejected operation can still have an entry, and a rolled-back transaction can leave none. Check the publication history or export approval record separately. An activity row alone cannot confirm publication or delivery.

## Staging operation

Install [shared-coupon-edit.sql](../postgres/shared-coupon-edit.sql) once on the shared staging database. The operator sets `coupon_editor` only for the designated administrator's two existing campus grants in one transaction. Verify both rows before committing. A grant change ends that campus session. Changing roles clears the permission. Without the extension or the opt-in, administrators retain their existing rights. Marketing retains its existing coupon tools.

After signing in again, choose **Osallistujat ja kyselyt → Kupongit → Uusi kuponki**. Save the draft, then review and publish it separately in **Ohjelmat ja kupongit**. Withdraw a published coupon there before editing it. Check the campus selector first. Each campus owns its own offers.

The **Campus** selector in the staff sidebar moves the active admin session between the two protected guides in the same tab. The **Editing** selector stays local to the selected guide. Finish or discard unsaved changes before switching. Each host continues to serve only its own documents, previews, uploads and reception screens.

Install [admin-switch.sql](../postgres/admin-switch.sql) once in a transaction on the shared database after both runtime logins are bound and before updating the guides. Only a signed-in staging administrator with both grants can switch. The receiving tab creates a private verifier. The original tab checks its pending selection and submits the public challenge to its own host. The destination redeems the proof within 60 seconds. The database checks both grants, rotates the session key, preserves the original expiry and records the switch. No session cookie or verifier travels in a URL. An interrupted handoff can be retried from the original guide until acceptance. Vercel may ask for access to the second protected project on first use.

If the switch is interrupted, choose **Try again** on the current guide. This checks its session. Before acceptance the original session remains available and a new switch replaces the old offer. After acceptance the original session and any previous session presented by the destination browser have ended. If the new cookie arrived, retry opens the destination. If it did not arrive, sign in again with a fresh authenticator code. Never send a handoff link or reuse a proof.

On staff sign-out the panel closes while the guide checks the session. If the guide cannot confirm sign-out, choose **Try again** to repeat sign-out. Confirm the sign-in form appears before leaving a shared device.

Test with a disposable account in both directions. Check that the selected campus name, guest link, draft, media and publish destination agree and that the previous host session stops working. A revoked grant, wrong proof, expired challenge or replay must fail. To roll back the panel, restore both previous guide builds before retiring the function. No content migration or change to the staff password or MFA enrolment is needed.

Use the work email at either staff sign-in. On first sign-in only, enter the private setup code, choose a password of at least 12 characters and enter a fresh six-digit authenticator code. The same enrolment works on both hosts. The second sign-in must use a later authenticator code. Leave setup blank after activation. Staff sessions expire after eight hours. A separate private reception code opens the designated test membership without sending real email. Keep it separate from staff access.

The [database definition](../postgres/shared.sql) and [role grants](../postgres/shared-grants.sql) are operator inputs. Provision each campus login without role memberships and bind it to its campus database UUID and environment. Supply GUIDE_KLUBI_URL per campus and the dedicated shared authority's GUIDE_KLUBI_MFA_KEY as sensitive settings on the two protected guide projects only. Keep both values out of the web bundle, logs, jobs and production. Both bindings must be enabled together. Do not copy existing campus MFA rows. Use a single new enrolment with the klubi-staging context, one staff row and a separate grant per campus. Disable an identity centrally to end all staff sessions. Deleting one campus grant cascades to its host sessions only.

Run the [paired test](../tests/shared-postgres.js) against a disposable PostgreSQL cluster after building the guide. The [migration function](../postgres/shared-import.sql) accepts a campus, its bound source UUID, a JSON array of membership rows and an array of member receipts. Keep stay receipts local. Import both frozen sources in one transaction. Repeating unchanged rows must preserve the mapping. A changed identity or duplicate email stops the transaction. Remove the import function after reconciling counts. Keep previous campus member tables inaccessible to the runtime to prevent fallback.

The dedicated staging project has its own recovery history and daily snapshot schedule. Before restoring, fence both guide logins and reconcile any changes to membership or consent. Restore to an isolated branch and verify mappings and receipts. Clear staff and member sessions and login challenges, disable staff and require fresh MFA enrolment before reopening. A campus-only restore must leave shared identities untouched and keep the old local roster fenced.

Before revoking access to local identities, deploy the paired outbox workers that recognise the retirement constraint. In the same transaction as the revocation, expire local sessions and add `ALTER TABLE guide.coupon_uses ADD CONSTRAINT member_receipts_retired CHECK (member IS NULL) NOT VALID` to each campus. This preserves historical receipts and blocks new local member receipts. Workers then skip retired session tables while continuing to process local invitations and visit sessions. Verify both jobs without granting workers shared account access.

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
