# Pajulahti security and data protection review

**Customer launch is on hold for implementation, verification and owner approval.** Local and protected staging tests use fictional records. No real guest upload, production account, DNS change or external mail is authorised by this review. A passing build cannot confirm provider settings or the organisation's legal basis.

## Decisions for the Pajulahti pilot

The [protected rehearsal](STAGING.md#follow-up-hosted-checks) used fictional data. Keep the signed decision record in the organisation's controlled system. Record the responsible role, named approver, decision, date, evidence and next review. Keep personal contact details, guest examples, agreements, access lists and credentials out of Git.

**1. Pilot scope.** The first Pajulahti pilot includes the full app except the campus map. Include the public guide, approved images, events, stays, private programmes, activities, surveys, coupons, Klubi and staff workflows. The separate map project owns the map. Exclude its navigation, direct routes, assets and staff controls from the pilot build. Test the public guide while signed out. The scope decision does not authorise production, DNS changes, customer imports or live email.

| Pilot decision | Agreed direction | Remaining action before launch |
| --- | --- | --- |
| 2. Staff access | Named MFA accounts. Reception manages stays and retrieves guest codes. Marketing edits content and campaigns. Only designated publishers publish. Only approved leads export guest data. | Review the named access list and approved export leads. Rehearse enrolment and identity verification for MFA resets with staff on campus. |
| 3. Guest data | Collect the minimum needed for each feature. Use structured feedback and neutral tags only. No free-text responses, sensitive notes or dates of birth. | Review the email, dates, event codes and allowed tags with the privacy owner. Review participation by minors with the privacy owner before importing their records. |
| 4. Retention | The privacy owner will propose periods for guest and member records, activities, coupons, invitations, answers, logs, exports, staff accounts, history and backup tiers. No default periods are approved. | Document [retention by purpose](https://www.edpb.europa.eu/sme/learn-the-basics/data-protection-basics_en), triggers, exceptions, holds, deletion and restoration procedures. Keep automatic record deletion and provider retention locks off until approved. Technical link and session expiry remain in effect. |
| 5. Recovery | Target at most one hour of lost changes and restoration of service within four hours. The pilot owner is the recovery keyholder. IT will propose the custody procedure. Backup retention stays with the privacy owner. | Agree on storage, access, rotation and emergency retrieval. Confirm a protected handover and test recovery if the keyholder is unavailable. Prove service recovery with the writer unavailable and test independent alerts and escalation. |
| 6. Pilot and incidents | The Pajulahti pilot owner runs the pilot and leads incident response. Record the name and contact details privately. | Document the guest contact channel, escalation route and procedure for stopping and resuming service. Rehearse a privacy incident and a critical error in arrival instructions with reception. |
| 7. Reviews | The pilot owner coordinates the provider, privacy and image-rights reviews and brings in specialists as needed. | Review Vercel, Neon and Cloudflare contracts, subprocessors, access, logs, locations and transfers. Confirm the controller, lawful basis, notices, protections for minors and [impact assessment](https://www.edpb.europa.eu/sme/be-compliant/be-compliant_en) decision. Verify image rights and credits. Record outcomes privately before a separate release decision. |

**Pilot implementation.** The PostgreSQL build omits map links, routes, artwork and editing controls. The local SQLite guide retains the existing map. The [operator account roles](../postgres/README.md#staff-access) separate access in the interface and the API. Reception uses an exact email in a POST body. Marketing sees counts and summary statistics. A separate export request checks the lead's current grant and accepts one campaign ID. It returns numeric ratings only. No account receives the combined guest and member roster. Small groups can still be identifiable in aggregate results. Review group sizes and who needs this access.

New imports use email and stay dates, with an optional event code and tags from a fixed list. Klubi uses email and optional tags. Legacy name columns remain empty on new records. Survey submissions reject comments, unexpected fields and out-of-range values. Previously stored text stays subject to the privacy review and is excluded from reports and exports. The privacy owner has not chosen retention periods.

**Hosted verification is in progress.** The [schema 8 rehearsal](STAGING.md#protected-schema-8-checks) put the app, worker and backup scheduler on the same release. The guest guide, map exclusion, unauthenticated staff denials and worker credential checks passed. The [five-role exercise](STAGING.md#protected-staff-checks) verified browser menus, direct requests, campaign exports and revocation using fictional MFA accounts. All five were disabled and their sessions and credentials cleared.

The first request-log sample after the change covered 83 guide requests, nine worker requests and three backup requests. It contained no matching fictional guest emails, staff test names, credential markers, token query parameters or survey answer objects. The runtime log query for that interval returned no entries. A second sample covering the staff exercise included 275 guide and six worker requests. It contained none of the same markers. Three static file requests ended with status 499. All three paths also returned 200 on other requests. No application API request in the sample returned a server error. The guide runtime query again returned no entries. These samples cannot establish what the providers retain, redact or expose elsewhere. Verify handling of sign-ins, invitation links, uploads, errors and exports with the providers and the privacy owner.

### Pilot access checks

Use separate fictional accounts for each grant. Test the screen, a direct request and a previously open session after revocation. Check that the server applies the current permissions when it commits a queued action.

| Grant | Must work | Must be blocked without another grant |
| --- | --- | --- |
| Reception | Import a fictional stay, correct the guest list and retrieve the individual code | Publishing, campaign changes and export of guest data |
| Marketing | Edit a draft and plan a test campaign using audience counts | Individual stay codes, guest data exports and publishing |
| Designated publisher | Review and publish an approved draft | Guest data, codes and exports |
| Approved export lead | Export only the authorised guest dataset | Publishing or changing a campaign |

Use the [staff exercise](PILOT.md) to check these boundaries with reception and marketing. Keep guest details out of screenshots, logs and public issue descriptions. Record which cases passed in the controlled operating record.

## Access and boundaries

| Area | Implemented and exercised | Evidence still needed before launch |
| --- | --- | --- |
| Staff | Named accounts, password and time-based authenticator for PostgreSQL staging, single-use setup and login codes, separate guide, publication, reception, marketing and export permissions, eight-hour sessions and immediate reset or disable | Operator reset, clock tolerance, session revocation and secure cookies passed on staging. Repeat with staff on separate devices. Check the reset process, network limits and proxy handling on site. |
| Guests and Klubi | Site and date checks, separate stay and member sessions, restricted offers, activity plan version checks and shared PostgreSQL attempt limits | Verify multiple real devices on campus Wi-Fi and a mobile network. Check throttled users cannot lock everyone out during normal arrivals. Rotate access codes privately. |
| Automation | Campus-bound Content API, permission-checked draft operations and undo. No staff cookie or database credentials for Codex. The scheduled outbox handles local invitations only. | Temporary staging access was revoked. Verify redaction throughout provider logs. Require reconciliation for any uncertain external delivery. Keep Brevo disconnected. |
| Guide and media | Public JSON uses only live data. Preview, uploads, token responses, surveys and private offers bypass shared caches. Upload processing checks decoded type, byte and pixel limits and strips metadata. | Verify lifecycle cleanup for abandoned originals and repeat on real phones. Verify image rights and credits. |
| Recovery | Encrypted independent logical export. Restore removes active logins and old MFA factors, disables staff, revokes API keys and clears work claims. | Complete the [operator drill](RECOVERY.md), rehearse credential rotation and reapply any subsequent corrections and erasures before reopening. |

The PostgreSQL limits use five-minute windows. Each account allows eight failed staff attempts or twelve guest or Klubi attempts. Each sign-in area also limits failures from one network address to 80. Successful sign-ins release their reservation. Buckets contain digests and expire in the scheduled cleanup. These are operational defaults to review during the campus exercise. Loopback uses the socket peer. Only the Vercel production runtime path accepts a single validated [platform address](https://vercel.com/docs/headers/request-headers#x-vercel-forwarded-for). Verify the direct deployment and any upstream proxies. Keep the application inaccessible by alternative routes that could bypass the trusted ingress.

See the [staff setup procedure](../postgres/README.md#staff-access). The authenticator follows the [OTP replay guidance](https://pages.nist.gov/800-63-4/sp800-63b.html) with a 30-second step, one step of clock tolerance and the most recent accepted step locked to the user row. The key for encrypted seeds is separate from the database, API keys, Blob credentials and recovery key. Authenticator codes can be phished. Require identity verification for resets and review passkeys before wider rollout.

## Data-owner decisions

Use the [GDPR text](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/) to review purpose, minimisation, transparency, retention, access and erasure, security, processors and transfers with the data owner. Record the responsible person, agreed purpose, lawful basis, retention and deletion method, incident escalation and a guest contact in the controlled operating record. No date below is an approved customer retention period.

| Data | Current handling | Decision or action |
| --- | --- | --- |
| Email, stay dates, camp code, access code, tags and activity choices | Stay login needs email and code. Reception retrieves one code after matching the email and stay. Staff removal clears the stay and associated plan, tags, sessions and invitation link. | Confirm identity checks at reception. Review CSV minimisation, delivery channel, shared-device logout, handling of minors and whether group names or tags may reveal sensitive information. |
| Invitations, survey links, ratings and historical comments | A released link has a 30-day technical lifetime. Ordinary stay removal leaves reporting records and answers. Identifying text may remain after removal. | Keep the pilot structured-only and manage any older comments under the approved retention policy. Specify retention separately from link expiry. Track detached responses by invitation ID for approved erasure. Restrict exports and delete local copies. |
| Klubi membership and offers | Member access codes are hashed. Rotation invalidates sessions. Membership is separate from a stay. | Review membership purpose, notice, tags and retention separately. Erasing a stay does not remove a membership. |
| Timestamped coupon receipts on staging | Public and member coupons require Klubi sign-in to redeem. Other receipts belong to the qualifying stay or member. Deleting the owner cascades to the receipt. Earlier anonymous browser receipts remain on the device and are excluded from account history. | Confirm purpose, notice, access, retention, shared-device cleanup and whether any accounting record is required separately. |
| Staff, guide text, photographs, history and draft snapshots | Historical copies support undo and recovery. Public media metadata and credits are visible. | Review permissions, consent or licensing, draft retention and correction of older copies. Never put guest lists, sensitive notes or secrets into guide fields. |
| Operational logs, credentials and backups | Backup receipts contain counts and identifiers. Logs must exclude request bodies, authorization, cookies, QR images, URL tokens and guest details. | Confirm redaction, access, key custody and retention in each service. Record erasure requests independently of backups. Check restored copies before releasing them. |

Review the contracted entities, agreements and subprocessors for [Vercel](https://vercel.com/legal/dpa), [Neon and Databricks](https://neon.com/platform-terms) and [Cloudflare](https://www.cloudflare.com/cloudflare-customer-dpa/). Verify the actual database, compute, Blob and recovery locations and the treatment of support, telemetry and cross-border access. Document any necessary transfer safeguards and the decision about an impact assessment. No agreements or retention schedules were accepted on behalf of the controller.

## Rehearse erasure

Use only an isolated staging operator shell and a separate privacy role. It needs schema usage, read access to identity and docs, and SELECT, DELETE and the row-lock privileges on stays, invitations and klubi_members. Keep application credentials out of the shell. Set `GUIDE_PG_ENV=staging`, `GUIDE_PG_ID` and `GUIDE_OPERATOR_URL`. Resolve the record in an authorised private view.

Run `npm run privacy -- stay 42` to preview a fictional stay. Other selectors are `member ID`, `survey ID`, `stays-before YYYY-MM-DD` (exclusive checkout date) and `surveys-before YYYY-MM-DD` (expiry before Helsinki midnight). The preview returns counts and a fingerprint. Review the intended records, any retention hold and linked invitations first. A stay operation also deletes its linked invitations and answers. Individual survey deletion can allow a later campaign to invite the stay again. Retain any required suppression decision separately.

After explicit approval, pause the worker and app, drain outstanding work and set `SURVEY_QUEUE_PAUSED=1` in the operator shell. Repeat the command with `--apply` followed by the reviewed fingerprint. The operation rejects changed selected records and active sends. Confirm remaining counts, sessions, exports, third-party copies and any detached answers. Retain a restricted audit of the action. Do not copy personal details into Git or the public issue tracker.
