# Codex workflow for this repository

**Push changes to `review` and wait for the user's explicit approval before merging into `main`.** Vercel publishes `main` to the [public sample](https://3k-guests.vercel.app/). Never push directly to `main`, enable auto-merge, or bypass approval with a manual production deployment.

1. Work on `review`. Run the relevant checks, commit only the intended changes and push to `origin/review`. Open or update the `review` → `main` pull request for automated checks. Leave it unmerged.
2. Verify that the [protected Vercel preview](https://3k-guests-git-review-jussi-saarinens-projects.vercel.app/) serves the pushed commit. Give the user the phone link, the short commit ID and what to test. For changes that require the separate PostgreSQL preview, follow [the staging instructions](ops/STAGING.md#publish-a-reviewed-app-change).
3. **Stop and wait for approval of that version.** Passing checks, a successful preview or approval of an earlier version do not authorize a merge. If the changes are revised, push them to `review` and repeat the phone review.
4. Once the user explicitly approves the release, confirm the pull request still points to the approved commit and the checks pass. Merge into `main` and verify the public deployment. Keep the `review` branch for future work.

## Campus settings

Keep Pajulahti and Kisakallio configured identically within the same environment. Plan, apply and verify settings changes for both campuses together. Follow the [paired preview checks](ops/STAGING.md#matching-campus-settings) before and after each change. Keep identities, data, credentials, storage and recovery history separate. Report any mismatch or unverified setting. This rule never authorizes a production change.
