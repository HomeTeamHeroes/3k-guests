# 3K Guest App roadmap

Launch the full standalone app, excluding the campus map, at **`opas.kolmekampusta.fi`** with a **Pajulahti** pilot, then add **Kisakallio** after reviewing the pilot. Guests should be able to open the public guide from a link or QR code without installing an app, creating an account or accepting notifications.

[Pajulahti](https://pajulahti-guide-stg-1228.vercel.app/admin/readiness) and [Kisakallio](https://kisakallio-guide-stg-1228.vercel.app/admin/readiness) have separate protected previews. The [production readiness review](ops/READINESS.md) covers both campuses. Customer rollout starts with Pajulahti.

## Pajulahti launch progress

**31 December 2026 · Daily survey processing proposed for both previews.** Replace the half-hourly schedules with [one morning run per campus](postgres/README.md#scheduled-test-outbox) at 07:00 UTC. Verify both first runs after approval and check that the midnight backups and 00:10 UTC verification continue. Results are saved on submission. Before enabling Brevo, agree the Finnish send time and daylight-saving policy, check eligibility again before sending, test duplicate prevention and retries with fictional recipients, and obtain separate live mail approval.

**Preview backup verification.** The [paired verifier](ops/PREVIEW_VERIFICATION.md) is scheduled daily on Vercel without querying Neon. Confirm scheduled results for both campuses and review failures in the private logs. Production verification and independent alert delivery remain open.

**29 December 2026 · Physical phone rehearsal passed.** The project owner reported a green result for the [staff exercise](ops/PILOT.md). Both hosted previews also passed automated checks for the [readiness dashboard](README.md#check-content-readiness) and live English and Swedish translations. [PR #38](https://github.com/HomeTeamHeroes/3k-guests/pull/38) fixed equivalent clock formats. [All four checks passed](https://github.com/HomeTeamHeroes/3k-guests/pull/38/checks) on `bd818ca`, the build tested on both previews. The merge `f84ef48` has the same file tree.

**GPT-6.3 Astra passed live tests on [Pajulahti](https://pajulahti-guide-stg-1228.vercel.app/admin/translations) and [Kisakallio](https://kisakallio-guide-stg-1228.vercel.app/admin/translations).** On each preview, ten fictional Finnish examples and one editor title produced English and Finland Swedish suggestions through Vercel AI Gateway. The tests covered official names and facility signs. Editors accepted each language separately, saved and reopened the draft, then restored the original content. Guest pages and publication history stayed unchanged. The [phone exercise](https://3k-guests-git-review-jussi-saarinens-projects.vercel.app/demo/app/admin/translations/) uses saved examples.

**30 December 2026 · Both guides transferred into closed production.** After [PR #43](https://github.com/HomeTeamHeroes/3k-guests/pull/43) merged as `402d2e8`, each [Frankfurt database](ops/PRODUCTION.md#closed-content-transfer) received its own campus and shared documents, including drafts, live copies and the two original publication records. All other application tables remain empty. No service login is enabled and neither customer guide is deployed.

**Backup activation is prepared and remains off.** Both [isolated restores](ops/PRODUCTION.md#backup-preparation-after-transfer) matched the transferred content. The private activation records are ready. Complete the offline handovers and obtain writer approval before creating the private store markers, enabling the restricted readers or scheduling copies.

**Both campuses passed the [protected hosted rehearsal](ops/CUSTOMER_REHEARSAL.md#protected-hosted-verification).** [PR #41](https://github.com/HomeTeamHeroes/3k-guests/pull/41) merged as `9af2367` with the approved `ddf8996` tree. The corrected test builds served all 37 assets per campus. Guest stays, staff MFA, private image uploads, publication, reversal and deployment rollback passed.

**30 December 2026 · Both campuses have seven days of Neon history.** After [PR #42](https://github.com/HomeTeamHeroes/3k-guests/pull/42) merged as `a37f2c4`, both [production archives](ops/PRODUCTION.md#production-archive-policy) received seven-day frequent and 30-day daily protection and expiry. Shared media stays locked pending review. Both archives are empty. Complete [offline key custody](ops/OFFLINE_CUSTODY.md) separately, then obtain approval for the writers and verify recovery from a scheduled copy. Customer access stays closed and independent monitoring remains deferred.

**Later, finalise the guides with staff.** Resolve the [33 guide questions](ops/CONTENT_REVIEW.md) in the protected editors. Confirm local facts, translations and image rights separately for each campus. Complete [owner decisions](ops/READINESS.md#decisions-before-customer-use) in parallel and keep access and privacy records private. Technical readiness at both sites leaves the Pajulahti-first pilot order unchanged.

**30 December 2026 · Paired readiness checks.** Both campuses recovered the earlier fictional edit in [isolated Neon branches](ops/PRODUCTION.md#neon-point-in-time-rehearsal). Short [R2 test locks](ops/STAGING.md#archive-retention-checks) blocked overwrite and deletion. Two [arrival rehearsals](ops/ARRIVAL_LOAD.md) passed for each campus, including storage failure and retry. The [staff and privacy exercise](ops/STAFF_PRIVACY.md) covered five MFA roles, revocation, restricted exports and erasure after restore.

**Restricted administration rehearsed, 30 December.** Both campuses passed ten [isolated Neon cases](ops/PRODUCTION_ADMIN.md#hosted-rehearsal) each after [PR #46](https://github.com/HomeTeamHeroes/3k-guests/pull/46) merged. Six changes committed once per campus and four cases closed without changes. All 20 receipts were verified. Both temporary branches are gone. The original databases are unchanged and production accounts and service logins remain inactive.

**Open work.** Complete the private roster and privacy decisions, verify credential handover with named recipients and arrange independent custody of the receipts. Each live administration case needs separate approval. Check [temporary image removal](ops/STAGING.md#temporary-upload-expiry) again after 31 December 00:00 UTC. Verify the full recovery and retention periods when enough history exists. Extend the [first matched day](ops/ARRIVAL_LOAD.md#matched-preview-day) to a representative week and busy arrival period. Independent monitoring remains deferred.

**8 of 10 steps have a rehearsal implementation.** This count tracks merged implementations. Step 9 remains in progress. Step 10 has passed the phone rehearsal and still needs an approved Pajulahti customer pilot. Each [closed production database](ops/PRODUCTION.md#closed-content-transfer) holds two guide documents and two original publications. The other 16 application tables are empty in each database. All six service logins remain disabled. Recovery with the owner's offline key, unattended production checks and an approved restart drill remain open.

**Customer launch is pending.** The protected staging guide is the full preview. It has separate data from the closed production environment. The public Vercel sample and its branch previews use browser-local data. Tests use fictional stays and a local test outbox. Production deployment, DNS changes, customer imports and live email each require separate approval.

| Step | Deliverable | Work status | Merge into `main` and checks | Remaining work |
| --- | --- | --- | --- | --- |
| 1 | Guide content, staff editing and Content API | Live Astra and [time validation](https://github.com/HomeTeamHeroes/3k-guests/pull/38) passed on both previews | [PR #8](https://github.com/HomeTeamHeroes/3k-guests/pull/8) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52178021899) · [PR #37 merged](https://github.com/HomeTeamHeroes/3k-guests/pull/37) · [Checks passed](https://github.com/HomeTeamHeroes/3k-guests/pull/37/checks) | Approve the final Finnish, English and Swedish content and campus-specific directions. |
| 2 | Named staff accounts, sessions and permissions | MFA, reset and revocation verified | [PR #9](https://github.com/HomeTeamHeroes/3k-guests/pull/9) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52179647738) | Approve named roles and export leads. Confirm MFA reset identity checks and shared network limits where evidence is missing. |
| 3 | Events, stays, activities, surveys, coupons and Klubi | [Guest and offer checks passed](ops/STAGING.md#follow-up-hosted-checks) | [PR #11](https://github.com/HomeTeamHeroes/3k-guests/pull/11) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52181892324) | Test larger mixed campaigns and shared devices with reception. The coupon-receipt rehearsal used a separate staging revision. |
| 4 | Private image uploads and migration | Private uploads and import verified. Original deletion pending. | [PR #12](https://github.com/HomeTeamHeroes/3k-guests/pull/12) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52243228121) | Verify each [expired original](ops/STAGING.md#temporary-upload-expiry) in its own store. Confirm any remaining phone upload and image-rights checks. |
| 5 | Scheduled surveys and expired sessions | Hosted outbox and expired claims verified | [PR #13](https://github.com/HomeTeamHeroes/3k-guests/pull/13) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52245002530) | [Worker replacement](ops/STAGING.md#arrival-and-outbox-checks) recovered expired claims on both previews. Keep external delivery disconnected until separately approved. |
| 6 | Public caching and cost controls | Hosted revalidation verified | [PR #14](https://github.com/HomeTeamHeroes/3k-guests/pull/14) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52246733031) | Expand the [initial measurements](ops/STAGING.md#arrival-and-outbox-checks) to a representative hosted week with a real arrival peak. Confirm provider budget alerts. |
| 7 | Encrypted backups and restore rehearsal | [Preview continuity verified](ops/RECOVERY.md#backup-continuity-across-the-staff-role-upgrade) · [isolated restore passed in 5 minutes 3 seconds](ops/PRODUCTION.md#isolated-frankfurt-rehearsal) | [PR #15](https://github.com/HomeTeamHeroes/3k-guests/pull/15) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52248396937) · [PR #20](https://github.com/HomeTeamHeroes/3k-guests/pull/20) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52271322368) · [PR #22](https://github.com/HomeTeamHeroes/3k-guests/pull/22) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52295824801) · [PR #26](https://github.com/HomeTeamHeroes/3k-guests/pull/26) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52317989926) · [PR #27](https://github.com/HomeTeamHeroes/3k-guests/pull/27) · [Checks](https://github.com/HomeTeamHeroes/3k-guests/pull/27/checks) · [PR #29](https://github.com/HomeTeamHeroes/3k-guests/pull/29) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52327715263) · [PR #32](https://github.com/HomeTeamHeroes/3k-guests/pull/32) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52339871889) · [Protected rehearsal and writer fix #35](https://github.com/HomeTeamHeroes/3k-guests/pull/35) · [Checks](https://github.com/HomeTeamHeroes/3k-guests/pull/35/checks) | Complete the two offline handovers and verify archive expiry. Repeat the restore at pilot scale with the owner’s key and rehearse restart. Independent monitoring and alert delivery remain deferred. [Review renewals](ops/RECOVERY.md#paired-storage-and-renewal-review) by 26 February 2027. |
| 8 | Security and data protection review | [Map exclusion](ops/STAGING.md#protected-schema-8-checks), [staff roles, restricted exports and ratings verified on staging](ops/STAGING.md#protected-staff-checks) | [PR #16](https://github.com/HomeTeamHeroes/3k-guests/pull/16) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52250745215) · [PR #21](https://github.com/HomeTeamHeroes/3k-guests/pull/21) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52272479011) · [PR #23](https://github.com/HomeTeamHeroes/3k-guests/pull/23) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52298435269) · [PR #24](https://github.com/HomeTeamHeroes/3k-guests/pull/24) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52311039093) · [PR #26](https://github.com/HomeTeamHeroes/3k-guests/pull/26) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52317989926) · [PR #27](https://github.com/HomeTeamHeroes/3k-guests/pull/27) · [Checks](https://github.com/HomeTeamHeroes/3k-guests/pull/27/checks) | Complete the [owner reviews](ops/READINESS.md#decisions-before-customer-use), including provider logs, access, privacy, retention and image rights. |
| 9 | Production deployment | [Full preview](ops/STAGING.md#publish-a-reviewed-app-change) active · [closed packages verified in isolation](ops/PRODUCTION.md#isolated-frankfurt-rehearsal) · [production logins disabled](ops/PRODUCTION.md#frankfurt-installation) | [PR #17](https://github.com/HomeTeamHeroes/3k-guests/pull/17) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52254046654) · [Rehearsal PR #18](https://github.com/HomeTeamHeroes/3k-guests/pull/18) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52261165421) · [PR #28](https://github.com/HomeTeamHeroes/3k-guests/pull/28) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52324298861) · [PR #30](https://github.com/HomeTeamHeroes/3k-guests/pull/30) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52330214007) · [PR #32](https://github.com/HomeTeamHeroes/3k-guests/pull/32) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52339871889) · [Job packages PR #33](https://github.com/HomeTeamHeroes/3k-guests/pull/33) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52347832357) · [Installation record PR #34](https://github.com/HomeTeamHeroes/3k-guests/pull/34) · [Tests passed](https://github.com/HomeTeamHeroes/3k-guests/actions/runs/52352405551) · [Protected rehearsal and writer fix #35](https://github.com/HomeTeamHeroes/3k-guests/pull/35) · [Checks](https://github.com/HomeTeamHeroes/3k-guests/pull/35/checks) | Establish key custody, prove unattended backups and rehearse the owner-approved restart. Keep staff and jobs disabled until the recovery, access and owner reviews pass. Obtain separate release and DNS approval before deploying to `opas.kolmekampusta.fi`. |
| 10 | Staff training and Pajulahti pilot | [Automated checks](ops/STAGING.md#automated-phone-rehearsal) and [physical phone rehearsal](ops/PILOT.md) passed. Customer pilot pending. | [PR #37](https://github.com/HomeTeamHeroes/3k-guests/pull/37) · [Checks](https://github.com/HomeTeamHeroes/3k-guests/pull/37/checks) · [PR #19](https://github.com/HomeTeamHeroes/3k-guests/pull/19) · [Checks](https://github.com/HomeTeamHeroes/3k-guests/pull/19/checks) | Agree on a pilot date, support cover and stop criteria. After approval, run Pajulahti and review the outcome before deciding on Kisakallio. |

[Open pull requests](https://github.com/HomeTeamHeroes/3k-guests/pulls) show changes awaiting review.

<!-- Update this tracker with every step. Record completed work, remaining checks, the PR and the next step. Count only steps merged on main and verify the tracker there after each merge. Confirm the live deployment separately. -->

## Milestones

The [production hosting plan](PRODUCTION_HOSTING.md) puts the React app and API on Vercel Pro and the PostgreSQL database on Neon Launch. Budget **€40–50 per month before VAT** for the pilot, including the existing Vercel subscription. See the [monthly estimates](PRODUCTION_HOSTING.md#monthly-cost) for the additional cost and usage assumptions.

The hybrid approach has two stages. At launch, the existing Drupal site can link to the standalone guide. In milestone 2, selected public information can also appear on Drupal pages automatically. The guide remains usable independently of Drupal.

| Milestone | Priorities | Outcome |
| --- | --- | --- |
| [1. Ready for customers](#1-ready-for-customers) | 1–5 | Staff can run the guide and collect feedback from real guests. |
| [2. Reduce operational workload](#2-reduce-operational-workload) | 6–11 | Guests get timely updates and staff spend less time copying information between systems. |
| [3. Increase customer loyalty and revenue](#3-increase-customer-loyalty-and-revenue) | 12–13 | Members receive relevant benefits and cashiers can verify each redemption. |

Lower numbers come first. Features with the same number share a priority. Difficulty estimates cover development and testing in the current app. The [features already built](#already-built) are listed separately.

| Difficulty | What it involves |
| --- | --- |
| Easy | A small change using existing functionality. |
| Moderate | A new workflow or integration with focused testing. |
| Challenging | Significant changes across the app, infrastructure or external services. |
| Complex | Multiple systems must agree on identity, permissions or transactions. |

**The full Pajulahti pilot excludes the map.** Include approved guide content and images, events, stays, private programmes, activities, surveys, coupons, Klubi and staff workflows. The separate map project owns all map development. Verify that pilot navigation, direct routes and staff screens omit the campus map. Existing demos and earlier rehearsal observations are separate from the pilot release.

## 1. Ready for customers

The [launch tracker](#pajulahti-launch-progress) shows the delivery order for this milestone. The priorities below group features by importance. Staff retain control of publishing. Customer records, survey answers and email delivery stay outside the assistant’s permissions.

| Priority | Feature | What changes and why it matters | Difficulty |
| --- | --- | --- | --- |
| 1 | Content API | Let authorised tools read guide content and save version-checked drafts. Staff can update many entries without overwriting a colleague’s edits. | Moderate |
| 1 | Model Context Protocol (MCP) for Codex | The [local Pajulahti pilot](mcp/README.md) connects Codex to the Content API. Staff can describe changes in plain language and review the result in one place. | Challenging |
| 2 | Vercel Pro production app | Serve the React guide, staff panel and API together. Release tested changes from `main` in a separate project so the public sample stays on fictional data. | Moderate |
| 2 | Neon Launch migration | Move guide history, staff access, stays, activities, surveys, Klubi and coupons to PostgreSQL. Verify concurrent edits, permissions and exact undo before moving real data. | Challenging |
| 2 | Private image uploads | Move uploads to private Vercel Blob. Keep draft photos private and preserve images needed to restore earlier versions. | Moderate |
| 2 | Scheduled survey processing | Use the scheduled PostgreSQL worker to catch up on missed runs and prevent duplicate test invitations. Verify the hosted schedule before connecting Brevo. | Challenging |
| 2 | Branded domain | Open `opas.kolmekampusta.fi` directly to Pajulahti. Verify HTTPS, campus links and QR codes on phones before printing. | Easy |
| 2 | Public content caching | Refresh published guide content when staff publish. Keep personal responses private and reduce repeated database requests, especially during busy arrivals. | Moderate |
| 2 | Automated backups | Configure Neon point-in-time recovery and encrypted off-site copies of data and images. Time a full restore before launch. | Challenging |
| 3 | Security and data protection | Review staff access, guest isolation, retention and deletion before importing real guest lists. Protect personal details, survey links and exports. | Challenging |
| 4 | Brevo delivery | Connect the existing survey queue to Brevo and verify delivery, failures and retries. Staff can follow up after checkout without sending each invitation manually. | Moderate |
| 5 | Translation review | [Review FI, EN and SV together](README.md#review-guide-translations). Confirm terminology and directions with staff at each campus before publishing. | Moderate |
| 5 | Content verification | Confirm photos and usage rights, contacts, directions, schedules and translations. Guests need accurate instructions from their first visit. | Moderate |
| 5 | Staff training and pilot | Practise publishing, restoring content and reviewing survey results with reception and marketing. Staff can resolve routine issues independently. | Easy |

**Deferred MCP connections.** Activation and end-to-end testing for Claude Code and GitHub Copilot are outside this milestone. Hosted connections and Microsoft 365 Copilot also remain deferred.

**Pilot check.** Use fictional guests to rehearse a stay from arrival to the test outbox. Check the guide in Finnish, English and Swedish on real phones, verify guest and campus isolation, and restore a backup. Rehearse the full pilot scope, including the staff role boundaries, member offers and coupon redemption. Confirm that the release omits the campus map. Approve real guest imports and mail delivery separately. Check a controlled survey delivery before wider sending. Review feedback, running costs and recovery times before expanding to Kisakallio.

## 2. Reduce operational workload

Keep event cards current manually until imports are reliable. Link each card to the official event page for details, registration and programme downloads.

### Installation, updates and content automation

| Priority | Feature | What changes and why it matters | Difficulty |
| --- | --- | --- | --- |
| 6 | Installable web app (PWA, C1) | Add a web app manifest so guests can install the guide on their iPhone or Android Home Screen and reopen it throughout their stay. | Moderate |
| 6 | Branded app icon | Give the guide a recognisable icon so guests can find it quickly. | Easy |
| 6 | Standalone view | Open the installed guide in its own window to leave more room for content. | Easy |
| 6 | Campus and language preferences | Reuse saved choices on launch so returning guests go directly to the right guide. | Easy |
| 6 | Installation invitation | Offer a dismissible prompt after guests explore the guide. Keep instructions in Services and hide the prompt once installed. | Easy |
| 6 | Automatic updates (C2) | Check for updates on opening and returning to the guide. Offer a refresh when needed without interrupting an active task. | Moderate |
| 7 | Menu app integration | Feed each campus’s dining hours and dated exceptions into Today, weekly schedules and search in all three languages. Staff update hours in one place. | Moderate |
| 8 | PDF programme imports | Extract dates, activities and descriptions into a draft. Organisers can check a programme instead of retyping it. | Challenging |
| 8 | AI-assisted content creation | Use the content API and MCP to draft events, activity choices and coupons together. Reuse details across related tasks. | Moderate |
| 9 | Automatic event imports | Match official listings to the right campus and event page. Keep dates, images and descriptions current without duplicating staff work. | Challenging |
| 9 | [Drupal integration](PRODUCTION_HOSTING.md#drupal-integration-in-milestone-2) | Start with published Pajulahti opening hours on one Drupal page. Staff update the guide once and both sites show the same information. Expand to other public blocks after testing expiry, corrections and outages. | Moderate |
| 9 | Outdated content detection | Flag expired events, broken links, stale schedules and missing translations so staff know what to fix first. | Moderate |

**Before switching data sources.** The menu integration estimate assumes a usable feed for both campuses. Keep existing hours in place until staff agree on a fallback for missing or stale data. Test how event imports handle cancellations, rescheduling, missing translations and manual edits before enabling automatic publication.

### Guest alerts and offline access

| Priority | Feature | What changes and why it matters | Difficulty |
| --- | --- | --- | --- |
| 10 | Campus announcements (D2) | Add a service worker, Web Push subscriptions and a server-side sender. Staff can reach guests at the affected campus even when the guide is closed. | Challenging |
| 10 | Schedule changes and closures | Link a timely alert to the affected service so guests avoid wasted trips and reception gets fewer repeat questions. | Moderate |
| 10 | Meal reminders | Let guests opt into reminders for meal times so they can plan around their programme. | Moderate |
| 10 | Activity reminders | Remind participants about activities in their personal plan and account for changes. This helps prevent missed sessions. | Challenging |
| 10 | Klubi offers | Let guests opt into general Klubi benefits separately from stay alerts and marketing. Guests can choose which offers interest them. | Challenging |
| 10 | Notification preferences | Ask for permission only after a guest chooses alerts. Offer separate topic choices and easy unsubscribe so guests stay in control. | Moderate |
| 10 | Automatic expiry | Stop stay alerts on the guest’s chosen end date and remove invalid subscriptions. Former guests avoid irrelevant notices. | Moderate |
| 10 | Staff notification composer | Let staff target a campus, language and topic, then preview, approve, schedule and expire a message. This reduces misdirected alerts. | Challenging |
| 11 | Offline essentials (C2) | Cache directions and reception details, mark offline data and show the last refresh. Guests can still get help if connectivity drops. | Challenging |

**Phone checks.** Test installation on the review deployment and updates from an older installed version on real iPhones and Android phones. Illustrate Share → Add to Home Screen on iPhone and offer the browser prompt on supported Android devices. Explain the Home Screen requirement for iPhone alerts (iOS 16.4 or newer) and allow supported Android browsers to subscribe without installation.

Test all three languages with the guide open, in the background and closed. Check locked screens, denied or revoked permissions, lost connections, expiry, campus targeting and where each notification opens. Keep important notices in the guide in case delivery fails. Exclude time-sensitive schedules, availability and personal tickets from offline caches.

## 3. Increase customer loyalty and revenue

Guests can show a coupon to the cashier and reopen a dated receipt. The checkbox on the guest’s phone does not verify who confirmed it.

| Priority | Feature | What changes and why it matters | Difficulty |
| --- | --- | --- | --- |
| 12 | Live Klubi accounts | Connect Oma Klubi to the existing membership system so members can access their actual benefits and staff avoid duplicate records. | Complex |
| 12 | Personalised member alerts | Once accounts are connected, use membership details, private tags and opt-in preferences to send relevant offers. | Challenging |
| 13 | Personal digital tickets | Issue individual swimming, gym or meal tickets in Oma Klubi. Members can present them without a paper voucher. | Challenging |
| 13 | Verified cashier redemption | Let signed-in staff confirm a ticket or coupon at checkout. Staff and members can see the outcome immediately. | Challenging |
| 13 | Duplicate redemption prevention | Extend the server’s single-use checks for member and stay coupons to individual tickets. Public coupon history currently stays in the browser. | Complex |
| 13 | Ticket tearing animation | Visually tear the ticket and mark it used after the server confirms redemption. Both people can recognise a completed transaction. | Easy |

**Redemption check.** Try the same ticket at two tills, refresh the screen and open it on another device. Only one redemption should succeed. If the connection drops, verify the recorded result before showing the ticket as used.

## Possible future features

- Remote visitor check-in
- Room allocations for group members

## Already built

These features are implemented in the app. The [public guide](https://3k-guests.vercel.app/) uses sample content. The [interactive preview](https://3k-guests-git-review-jussi-saarinens-projects.vercel.app/demo/?lang=en) requires Vercel sign-in and stores fictional data in each tester’s browser. Use the [paired guest and staff guides](README.md#test-a-feature-on-vercel) for the full app.

| Feature | Benefit | Difficulty |
| --- | --- | --- |
| Multilingual guest guide | Guests can browse in Finnish, English or Swedish. | Moderate |
| AI-assisted translations | Editors on both protected previews can configure official names and terminology, review GPT-6.3 Astra suggestions and save approved wording for reuse. | Moderate |
| Two-campus support | Staff can maintain Pajulahti and Kisakallio in one application. | Challenging |
| Glass and Classic styles | Guests can choose and keep their preferred presentation. | Moderate |
| Admin panel and publishing | Staff can update campus content independently. | Challenging |
| Drafts, previews and revision history | Staff can check changes privately and recover previous publications. | Challenging |
| Opening hours and exceptions | Guests can check regular hours and date-specific changes. | Challenging |
| Personalised event information | Signed-in participants see the programme relevant to their stay. | Challenging |
| Optional activity selector | Participants can build a personal plan and spot overlaps. | Challenging |
| Calendar export | Guests can add selected activities to their own calendar. | Moderate |
| Customer imports | Staff can import a stay list instead of entering guests individually. | Moderate |
| Klubi roster and private tags | Staff can group members and participants without exposing labels to guests. | Moderate |
| Scheduled survey queue | Staff can prepare invitations by date or checkout and test them in the local outbox. | Challenging |
| Survey analytics | Staff can compare response rates, satisfaction and feedback across events. | Challenging |
| Scheduled and targeted coupons | Staff can time offers and choose public, member or participant audiences. | Challenging |
| Coupon history | Guests can open used coupons and see the original date and time in Helsinki. | Moderate |
| Interactive testing environment | Colleagues can try guest and admin workflows without contacting customers. | Moderate |
