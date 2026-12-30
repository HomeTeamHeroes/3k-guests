# Klubi preview

Use fictional records only. The customer deployment has no simulated mail or membership import. The public sample has browser-local data. Each protected preview has its own database. Anyone with preview access and an exact test address can retrieve a simulated code for that address.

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
