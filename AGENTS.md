# Codex workflow for this repository

**Push changes to `review` and wait for the user's explicit approval before merging into `main`.** Vercel publishes `main` to the [public sample](https://3k-guests.vercel.app/). Never push directly to `main`, enable auto-merge, or bypass approval with a manual production deployment.

1. Work on `review`. Run the relevant checks, commit only the intended changes and push to `origin/review`. Open or update the `review` → `main` pull request for automated checks. Leave it unmerged.
2. Verify that the [protected Vercel preview](https://3k-guests-git-review-jussi-saarinens-projects.vercel.app/) serves the pushed commit. Give the user the phone link, the short commit ID and what to test. For changes that require the separate PostgreSQL preview, follow [the staging instructions](ops/STAGING.md#publish-a-reviewed-app-change).
3. **Stop and wait for approval of that version.** Passing checks, a successful preview or approval of an earlier version do not authorize a merge. If the changes are revised, push them to `review` and repeat the phone review.
4. Once the user explicitly approves the release, confirm the pull request still points to the approved commit and the checks pass. Merge into `main` and verify the public deployment. Keep the `review` branch for future work.

## Campus settings

Keep Pajulahti and Kisakallio configured identically within the same environment. Plan, apply and verify settings changes for both campuses together. Follow the [paired preview checks](ops/STAGING.md#matching-campus-settings) before and after each change. Report any mismatch or unverified setting. This rule never authorizes a production change.

### Shared Klubi and staff access

- Use **one Klubi database per environment** for both campuses. Each customer has one stable membership ID, verified email, profile, optional marketing preference and history. Registration, API import, backup CSV import, email changes and withdrawal must use the same records from either campus. Keep the originating campus on coupons, redemptions, purchases, rewards and event links. Respect each offer's eligibility and redemption rules.
- Use one personal staff identity and one MFA enrollment per person across both campuses. Authorize each campus and capability on the server. The designated staging administrator may manage reception and Klubi, edit content and publish at both campuses. This grant does not extend to other staff, exports, infrastructure administration or production. Keep personal addresses, setup codes and MFA material out of Git.
- Keep campus content, stays, survey responses, service credentials, private files and campus recovery histories separate. Protect and back up shared records independently. Never copy passwords or MFA seeds between campus databases. Keep test, staging and production isolated.
- During migration, preserve existing records and receipts. Reconcile campus-local IDs explicitly and review conflicting accounts before linking them. Verify one registration, repeat import, consent withdrawal, email change, session revocation and staff permissions from both campuses before switching over. Follow the [transition checks](ops/SHARED_KLUBI.md#transition-checks).
