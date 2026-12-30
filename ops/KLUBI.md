# Klubi preview

Use fictional records except for the privately provisioned staging identities and any approved verification inbox described below. The customer deployment has no simulated mail or membership import. The public sample has browser-local data. Both guides use [shared Klubi and staff accounts](SHARED_KLUBI.md). Sign in separately on each host using the same account. The privately provisioned test customer uses **Use a reception code** on either campus. The browser test inbox never issues a code for that address. No marketing permission or mailbox verification is inferred from provisioning. Anyone with preview access and an exact test address can retrieve a simulated code for that address.

## Verification email templates

Open the [protected email gallery](https://3k-guests-git-review-jussi-saarinens-projects.vercel.app/klubi-emails/) to compare signup, sign-in, recovery and reception address changes in Finnish, English and Swedish. The sample code has no access to the app. Previewing a message sends no email.

The app renders [HTML and plain text](../klubiTemplates.js) together. The same guest form selects signup for a new address and sign-in for an existing member. Recovery has its own instructions. Reception address changes remain simulated. The official white logo is a PNG rendered from the supplied SVG. Use an immutable public image URL without recipient details so email readers can fetch it without Vercel sign-in.

## Brevo phone test

The two protected guide projects can deliver verification codes to one approved mailbox. Without configuration only generated test addresses work. Do not configure the public sample, workers, backups or customer apps. Do not add a real address, sender or key to Git.

1. Follow the [paired checks](STAGING.md#matching-campus-settings). Use the same verified Brevo sender and approved test recipient on both campuses. Generate a separate expiring API key for each staging guide.
2. In each protected guide project's stable environment, set all three variables as **Sensitive**. Use `GUIDE_KLUBI_BREVO_KEY` for the campus API key, `GUIDE_KLUBI_FROM` for the verified sender address and `GUIDE_KLUBI_RECIPIENT` for the sole approved recipient. No display names or address lists. Partial configuration fails closed.
3. Check both projects and stage the same reviewed package on both. Confirm the protected wallet reports `klubiMail: "pilot"` and the other campus returns 404. Request one code from each guide, use the matching inbox message in the original browser, and finish with fictional names. Sign out and sign back in. Before migration, expect separate accounts. After migration, verify the same membership ID and apply each offer’s eligibility and use limits.
4. Real codes go to Brevo only. Generated addresses still use the simulated inbox. Imports and reception email changes remain fictional. The app does not subscribe the tester to marketing, send surveys or sync with another membership service. The real address and membership are stored in the membership database and its backups. Brevo processes the verification message.
5. To end the test, revoke both dedicated keys, remove all three settings on both guides and redeploy the checked package. Verify simulated-only mode and follow the campus erasure procedure for the test accounts. Do not restore an older deployment with live credentials.

## Reception rehearsal

Open [Pajulahti](https://pajulahti-guide-stg-1228.vercel.app/admin/surveys) or [Kisakallio](https://kisakallio-guide-stg-1228.vercel.app/admin/surveys) with a named reception account and MFA. Select **Klubi**.

1. Choose **Generate API sample**. Copy a generated address, preview the batch and confirm. Use that address in the guest flow. An imported member verifies the address before first access.
2. Open **Import a CSV file** for the backup route. Download the template, select it, preview and confirm. Import it again and verify the row is skipped. Change the external ID while keeping the same email and check the conflict.
3. Look up the exact email or numeric membership ID. Check the name, status and used coupons. Try a name correction. Ending sessions leaves the account active. Suspending it blocks sign-in until reactivation.
4. Verify the fictional member's identity independently before starting an email change. Generate a new test address, confirm the identity check, request a test code, fill it from the test inbox and confirm. The response simulates the old-address notice. Prior sessions end and email marketing turns off. Verify the same ID and receipts after signing in with the new address. Reception-code accounts stay separate.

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

Review `add`, `skipped` and one-based record numbers in `errors`. A clean preview returns `version`. Send the same payload with that value in `confirm` to commit. A stale preview, duplicate within a batch or conflicting email or ID blocks the entire write. Matching pairs are skipped even if other fields differ. Correct existing records separately. Re-import cannot override an in-app withdrawal. The preview stores preferences and audit events on the member record. A member deletion also removes them.

## Database rollout

Fresh test and staging migrations include [the preview extension](../postgres/klubi-preview.sql). For existing schema 8 staging databases verify environment and campus identity first, then apply the additive extension to both in the coordinated staging procedure before switching the guides. It adds a unique external ID and JSONB profile. Existing sessions, tags, coupon receipts and legacy name columns remain separate. Existing email members with no profile can have names added at reception. Older snapshots restore with an empty profile and no external ID. Use the updated recovery code for new preview snapshots.

Keep live imports and real delivery disabled. Before any customer rollout, agree on the source of truth, correction and withdrawal sync, ownership checks, retention, privacy notice, mail transport and an independently controlled verification procedure. Purchases, rewards and event linking are outside this preview.
