# Klubi preview

Use fictional records except for the privately provisioned staging identities and any approved verification inbox described below. The customer deployment has no simulated mail or membership import. The public sample has browser-local data. Both guides use [shared Klubi and staff accounts](SHARED_KLUBI.md). Sign in separately on each host using the same account. The privately provisioned test customer uses **Use a reception code** on either campus. The browser test inbox never issues a code for that address. No marketing permission or mailbox verification is inferred from provisioning. Anyone with preview access and an exact test address can retrieve a simulated code for that address.

## Interrupted sessions

After an interrupted sign-in or recovery, the guide checks the wallet on this device. If it still asks you to sign in, request a fresh code. A completed recovery may already have signed out your other devices.

If sign-out is interrupted, the guide hides the account and receipts. **Check sign-out** checks this device again. If it is still signed in, repeat the original sign-out choice. Wait for **Sign in or join Klubi** before handing over a shared device. A signed-out screen on one device cannot confirm that every other device was signed out. Use recovery if you need to close all earlier sessions.

## Verification email templates

Open the [protected email gallery](https://3k-guests-git-review-jussi-saarinens-projects.vercel.app/klubi-emails/) to compare signup, sign-in, recovery and reception address changes in Finnish, English and Swedish. The sample code has no access to the app. Previewing a message sends no email.

The app renders [HTML and plain text](../klubiTemplates.js) together. The same guest form selects signup for a new address and sign-in for an existing member. Recovery has its own instructions. Reception address changes remain simulated. The official white logo is a PNG rendered from the supplied SVG. Use an immutable public image URL without recipient details so email readers can fetch it without Vercel sign-in.

## Brevo phone test

Both protected guides use one staging delivery service. It holds the only Brevo credential and has no access to the membership database. The guides retain their own signed Vercel identities. Neither the public sample nor the production package uses this service. Keep addresses, API keys and authorization headers out of Git and logs.

1. Run the [paired checks](STAGING.md#matching-campus-settings). Use the dedicated unlinked Vercel project **klubi-mail-stg-1228** in Frankfurt with Node 24, system environment variables enabled and sign-in protection on every URL. Use [Trusted Sources](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/trusted-sources) to allow only the production slots of the two staging guide project IDs to reach this staging service's production slot. Each guide uses team-scoped OIDC. The service verifies the token's signature, issuer, audience, team, project, environment and subject.
2. Set four **Sensitive** variables on that slot alone. Use `KLUBI_MAIL_CALLERS` for JSON with `owner` (team ID), `pajulahti` and `kisakallio` (respective staging guide project IDs). Use `GUIDE_KLUBI_FROM` for the verified sender, `GUIDE_KLUBI_RECIPIENT` for the single approved mailbox, and `GUIDE_KLUBI_BREVO_API` for one expiring transactional key. Do not copy these settings into any campus project.
3. Run `npm run build:klubi-mail` from the checked revision and deploy only the generated directory to the mail project. Its build runs a [Brevo sandbox check](https://developers.brevo.com/docs/using-sandbox-mode) for each campus with delivery disabled. Check both sandbox results before promoting. Redeploy this service after rotating the key. Use the same reviewed guide package on both protected guides. No database or scheduler change is needed for mail.
4. Verify the wallet shows `klubiMailService` as `ready` and `klubiMail` as `pilot` for its own campus and the other campus returns 404. The guides cache the allowed mailbox digest for up to one minute. A missing key reports `pending` and a failed service check reports `unavailable`. In either case only generated fictional test addresses can receive simulated codes. Failed real sends never fall back to the browser inbox.
5. On the [Pajulahti guide](https://pajulahti-guide-stg-1228.vercel.app/pajulahti#coupons) choose **Kirjaudu tai liity Klubiin**. Request a code with the approved address, use the code in the original browser and complete registration with fictional names if needed. Repeat on [Kisakallio](https://kisakallio-guide-stg-1228.vercel.app/kisakallio#coupons). Check the campus branding, shared membership ID and separate browser sessions. Test recovery last because it signs other devices out.

Brevo processes the verification message. The staging membership and backups contain the approved account. Imports and reception email changes remain simulated. No marketing subscription or external membership sync occurs. To stop real mail, revoke the one Brevo key, remove it from this project, redeploy and verify simulated-only mode on both campuses. Follow the shared account erasure procedure if requested.

## Reception rehearsal

Open [Pajulahti](https://pajulahti-guide-stg-1228.vercel.app/admin/surveys) or [Kisakallio](https://kisakallio-guide-stg-1228.vercel.app/admin/surveys) with a named reception account and MFA. Select **Klubi**.

1. Choose **Generate API sample**. Copy a generated address, preview the batch and confirm. Use that address in the guest flow. An imported member verifies the address before first access.
2. Open **Import a CSV file** for the backup route. Download the template, select it, preview and confirm. Import it again and verify the row is skipped. Change the external ID while keeping the same email and check the conflict.
3. Look up the exact email or numeric membership ID. Check the name, status and used coupons. Try a name correction. Ending sessions leaves the account active. Suspending it blocks sign-in until reactivation.
4. Verify the fictional member's identity independently before starting an email change. Generate a new test address, confirm the identity check, request a test code, fill it from the test inbox and confirm. The response simulates the old-address notice. Prior sessions end and email marketing turns off. Verify the same ID and receipts after signing in with the new address. Reception-code accounts stay separate.

If another registration or import claims the address during the verified change, reception gets the existing duplicate-address message (HTTP 409). The original member keeps their address, sessions, consent and receipts. Check the two records independently before proceeding. A self-registered member has no external ID. Importing the same address with a new external ID requires reconciliation and blocks the batch.

## API contract

POST JSON to `/api/surveys/{campus}/klubi/import` with the same-origin reception session and `X-Guide: staff`. Use `pajulahti` or `kisakallio` on its own host. The API accepts a push of up to 250 records. There is no live external connector, scheduled sync or API key. The admin sample exercises this endpoint.

```json
{
  "rows": [
    {
      "externalId": "sample-001",
      "email": "test-1234567890abcdef12345678@klubi.example.invalid",
      "firstName": "Testi",
      "lastName": "Esimerkki"
    }
  ]
}
```

Generate a fresh 24-character random hexadecimal suffix for each address. For CSV send a single `csv` string with a UTF-8 header `externalId,email,firstName,lastName`. Both formats optionally accept `registeredAt` and the complete group `marketing` (granted or withdrawn), `marketingAt` and `wording` (source wording version). Use UTC ISO timestamps ending in Z. Missing permission leaves marketing off.

Review `add`, `skipped` and one-based record numbers in `errors`. A clean preview returns `version`. Send the same payload with that value in `confirm` to commit. A stale preview, duplicate within a batch or conflicting email or ID blocks the entire write. Matching pairs are skipped even if other fields differ. Correct existing records separately. Re-import cannot override an in-app withdrawal. The preview stores preferences and audit events on the member record. Reception cannot [remove shared members](SHARED_KLUBI.md#shared-membership-removal) from either guide.

## Database rollout

Fresh test and staging migrations include [the preview extension](../postgres/klubi-preview.sql). For existing schema 8 staging databases verify environment and campus identity first, then apply the additive extension to both in the coordinated staging procedure before switching the guides. It adds a unique external ID and JSONB profile. Existing sessions, tags, coupon receipts and legacy name columns remain separate. Existing email members with no profile can have names added at reception. Older snapshots restore with an empty profile and no external ID. Use the updated recovery code for new preview snapshots.

Keep live imports and real delivery disabled. Before any customer rollout, agree on the source of truth, correction and withdrawal sync, ownership checks, retention, privacy notice, mail transport and an independently controlled verification procedure. Purchases, rewards and event linking are outside this preview.
