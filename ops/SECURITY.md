# Pajulahti security and data protection review

**Decision for the pilot: hold for hosted verification and owner approval.** Local tests use fictional records. No real guest upload, production account, DNS change or external mail is authorised by this review. A passing build cannot confirm provider settings or the organisation's legal basis.

## Access and boundaries

| Area | Implemented and exercised | Evidence still needed before launch |
| --- | --- | --- |
| Staff | Named accounts, password and time-based authenticator for PostgreSQL staging, single-use setup and login codes, separate publishing and survey grants, eight-hour sessions and immediate reset or disable | Reception and marketing sign in on separate devices. Test lost phone, recovery, offboarding and clock drift. Verify HTTPS, exact origin, secure cookies and proxy IP handling on the protected deployment. |
| Guests and Klubi | Site and date checks, separate stay and member sessions, restricted offers, activity plan version checks and shared PostgreSQL attempt limits | Verify multiple real devices on campus Wi-Fi and a mobile network. Check throttled users cannot lock everyone out during normal arrivals. Rotate access codes privately. |
| Automation | Campus-bound Content API, permission-checked draft operations and undo. No staff cookie or database credentials for Codex. The scheduled outbox handles local invitations only. | Issue separate short-lived staging keys. Verify revocation and log redaction. Require reconciliation for any uncertain external delivery. Keep Brevo disconnected. |
| Guide and media | Public JSON uses only live data. Preview, uploads, token responses, surveys and private offers bypass shared caches. Upload processing checks decoded type, byte and pixel limits and strips metadata. | Test private Blob access, front-end caching, large uploads, expiry and withdrawal with provider infrastructure. Verify image rights and credits. |
| Recovery | Encrypted independent logical export. Restore removes active logins and old MFA factors, disables staff, revokes API keys and clears work claims. | Complete the [operator drill](RECOVERY.md), rehearse credential rotation and reapply any subsequent corrections and erasures before reopening. |

The PostgreSQL limits use five-minute windows. Each account allows eight failed staff attempts or twelve guest or Klubi attempts. Each sign-in area also limits failures from one network address to 80. Successful sign-ins release their reservation. Buckets contain digests and expire in the scheduled cleanup. These are operational defaults to review during the campus exercise. Loopback uses the socket peer. Only the Vercel production runtime path accepts a single validated [platform address](https://vercel.com/docs/headers/request-headers#x-vercel-forwarded-for). Verify the direct deployment and any upstream proxies. Keep the application inaccessible by alternative routes that could bypass the trusted ingress.

See the [staff setup procedure](../postgres/README.md#staff-access). The authenticator follows the [OTP replay guidance](https://pages.nist.gov/800-63-4/sp800-63b.html) with a 30-second step, one step of clock tolerance and the most recent accepted step locked to the user row. The key for encrypted seeds is separate from the database, API keys, Blob credentials and recovery key. Authenticator codes can be phished. Require identity verification for resets and review passkeys before wider rollout.

## Data-owner decisions

Use the [GDPR text](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/) to review purpose, minimisation, transparency, retention, access and erasure, security, processors and transfers with the data owner. Record the responsible person, agreed purpose, lawful basis, retention and deletion method, incident escalation and a guest contact in the controlled operating record. No date below is an approved customer retention period.

| Data | Current handling | Decision or action |
| --- | --- | --- |
| Name, email, stay dates, camp code, access code, tags and activity choices | Stay login needs email and code. Administrators with survey access can retrieve the stay code. Staff removal clears the stay and associated plan, tags, sessions and invitation link. | Limit who may retrieve codes. Review CSV minimisation, delivery channel, shared-device logout, handling of minors and whether group names or tags may reveal sensitive information. |
| Invitations, survey links, responses and free text | A released link has a 30-day technical lifetime. Ordinary stay removal leaves reporting records and answers. Identifying text may remain after removal. | Decide whether to collect free text. Specify retention separately from link expiry. Track detached responses by invitation ID for approved erasure. Restrict exports and delete local copies. |
| Klubi membership and offers | Member access codes are hashed. Rotation invalidates sessions. Membership is separate from a stay. | Review membership purpose, notice, tags and retention separately. Erasing a stay does not remove a membership. |
| Staff, guide text, photographs, history and draft snapshots | Historical copies support undo and recovery. Public media metadata and credits are visible. | Review permissions, consent or licensing, draft retention and correction of older copies. Never put guest lists, sensitive notes or secrets into guide fields. |
| Operational logs, credentials and backups | Backup receipts contain counts and identifiers. Logs must exclude request bodies, authorization, cookies, QR images, URL tokens and guest details. | Confirm redaction, access, key custody and retention in each service. Record erasure requests independently of backups. Check restored copies before releasing them. |

Review the contracted entities, agreements and subprocessors for [Vercel](https://vercel.com/legal/dpa), [Neon and Databricks](https://neon.com/platform-terms) and [Cloudflare](https://www.cloudflare.com/cloudflare-customer-dpa/). Verify the actual database, compute, Blob and recovery locations and the treatment of support, telemetry and cross-border access. Document any necessary transfer safeguards and the decision about an impact assessment. No agreements or retention schedules were accepted on behalf of the controller.

## Rehearse erasure

Use only an isolated staging operator shell and a separate privacy role. It needs schema usage, read access to identity and docs, and SELECT, DELETE and the row-lock privileges on stays, invitations and klubi_members. Keep application credentials out of the shell. Set `GUIDE_PG_ENV=staging`, `GUIDE_PG_ID` and `GUIDE_OPERATOR_URL`. Resolve the record in an authorised private view.

Run `npm run privacy -- stay 42` to preview a fictional stay. Other selectors are `member ID`, `survey ID`, `stays-before YYYY-MM-DD` (exclusive checkout date) and `surveys-before YYYY-MM-DD` (expiry before Helsinki midnight). The preview returns counts and a fingerprint. Review the intended records, any retention hold and linked invitations first. A stay operation also deletes its linked invitations and answers. Individual survey deletion can allow a later campaign to invite the stay again. Retain any required suppression decision separately.

After explicit approval, pause the worker and app, drain outstanding work and set `SURVEY_QUEUE_PAUSED=1` in the operator shell. Repeat the command with `--apply` followed by the reviewed fingerprint. The operation rejects changed selected records and active sends. Confirm remaining counts, sessions, exports, third-party copies and any detached answers. Retain a restricted audit of the action. Do not copy personal details into Git or the public issue tracker.
