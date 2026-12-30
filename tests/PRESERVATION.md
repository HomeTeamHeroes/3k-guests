# Functionality preservation matrix

Baseline for [Option B](../MODERNIZATION_PLAN.md) at [9f3a697](https://github.com/HomeTeamHeroes/3k-guests/tree/9f3a697). Each row is a contract for future changes. The test column identifies existing evidence, often partial. The last column identifies checks still needed. Use fictional records and compare both allowed and denied outcomes. Keep private captures, identifiers and operator evidence outside Git.

## Where each contract applies

| Surface | Required behavior and limits |
| --- | --- |
| Local Node and SQLite | Full guide for both campuses with maps, local files, single local administration and optional SMTP. Preserve dev and built modes, the separate single-campus volume rehearsal, storage identity checks, pause and graceful shutdown. The local survey demo uses disposable memory, separate cookies and no delivery. |
| Public sample and protected branch root | Static, both campuses, approved photos, Services instead of map, external directions, fictional Oma Klubi and browser receipts. No server API, uploads or staff data. Keep deep links under both `/` and the local Pages test path `/3k-guests/`. |
| Protected interactive demo | Branch build additionally includes `/demo/` and `/klubi-emails/`. Keep the fictional launcher, guest and staff interactions, browser-local state, reset, simulated outbox, two saved AI examples and message gallery. No server membership or live sending. |
| Disposable PostgreSQL 18 | Loopback only. [Contracts](../postgres/README.md#run-the-contracts) include campus-local compatibility fixtures and a separate two-guide, three-database shared fixture. The pilot phone suite uses independent rosters. Only the shared fixture proves cross-host account behavior. |
| Protected staging | One pilot guide per campus, no embedded map or starter photos. Shared Klubi and staff, host sessions, local survey outboxes, private media, scheduled backups and verifiers. Generated test inboxes and the [restricted staging sender](../ops/KLUBI.md) have distinct delivery rules. |
| Customer targets | Keep the [closed entry](../scripts/production-entry.js), pinned campus and storage checks, unscheduled jobs and separate [candidate rehearsal](../ops/CUSTOMER_REHEARSAL.md). Candidate identities are still local. Customer access, shared migration, imports, mail and launch remain gated. |

## Guest experience

Test both campuses in Finnish, English and Swedish (FI/EN/SV), Glass and Classic, phone and desktop. Preserve official logos, localized names, photos, layout, navigation and interactions. Compare staff interfaces in FI and EN. Test names below refer to files in this directory.

| Preserve | Existing tests | Additional acceptance |
| --- | --- | --- |
| Campus picker, home, language, remembered style, style bar, direct links, bottom navigation, Back, swipe and reading position | `demo.test.js`, `guide.test.js` | Repeat fixed-time comparisons with blocked storage, orientation changes and long translations. |
| Guestbook, check-in/out, reception, Wi-Fi, contacts, facilities, services, notices, search synonyms and link language badges, official pages, external directions | `day.test.js`, `demo.test.js`, `guide.test.js` | Foreground refresh after urgent publication or withdrawal. Confirm link destination, accessibility and facts with staff. |
| Helsinki Today, meals, café, weekly hours, date exceptions, closing times, activity and event lists, details and booking links | `day.test.js`, `guide.test.js`, `demo.test.js` | Reordered meals, overnight intervals, simultaneous exceptions, device clock changes. Agree priority before correcting the observed order dependency. |
| Full local map, points, categories, legend, zoom, search and selected place. Pilot and public exclusions | `guide.test.js`, `staging-postgres.js`, `demo.test.js` | Check map editor, QR deep links and pilot route and asset exclusion after any packaging change. |
| Keyboard, focus, accessible names, touch targets, photo cropping, eager and lazy loading, text fallback and reduced motion | `guide.test.js` (selected axe checks), `demo.test.js`, `institute-logo.js` | Real iOS and Android, keyboard exit, zoom, screen readers, contrast over photos, modal announcements and fallback language markup. |
| Stay login, logout, date and programme access, personalized hero, instructions and links | `surveys.test.js`, `arrival-postgres.js`, `pilot-phone.js`, `customer-rehearsal.js` | Lost login or logout response, reload, shared-device privacy, revocation during a read and safe retry. |
| Activity selection, details, overlap warning, moving, removing, saved plan version and calendar export | `activities.test.js`, `surveys.test.js`, `pilot-phone.js` | Selector off and back on, conflicting edits, Helsinki missing and repeated 03:30 and real calendar imports. |
| Survey links, structured ratings, optional answers and single submission | `surveys.test.js`, `pilot-phone.js`, `phone-demo.js` | Separate expired links from transient load errors. Recover a lost confirmation without a second response. |
| Sample membership card, purchases, bookings, benefits, cashier step, original time, legacy and unavailable browser storage, sign-out and reset | `demo.test.js`, `phone-demo.js` | Compare each static release surface, two independent browsers and state across upgrades. Sample purchases are fictional. |

## Staff and integrations

| Preserve | Existing tests | Additional acceptance |
| --- | --- | --- |
| Named login, one MFA enrollment, replay denial, expiry, reset, per-host sessions, same-tab staging switch, grant removal and central disable | `staff-postgres.js`, `security-postgres.js`, `shared-postgres.js` | Test both directions in browsers, interrupted handoff, unsaved edits, concurrent revocation and active sessions on both hosts at disable. |
| **Editor** saves and previews drafts, edits menus, cards, schedules, map points where supported and shared labels. Upload, crop, reorder, hide, QR, revision restore and assistant undo | `guide.test.js`, `content.test.js`, `assistant-edits.test.js`, `blob-postgres.js` | Compare private mobile and desktop previews, conflicts, historical media and publication isolation. Deny publishing, roster and export. |
| **Marketing** can edit, draft programmes and coupons, define audiences, preview, schedule or cancel campaigns and read aggregate response, satisfaction and NPS results | `staff-privacy.js`, `pilot-phone.js`, `surveys.test.js`, `coupons.test.js` | Two stale forms, expired eligibility and concurrent cancellation. Deny guest codes, publishing and exports. |
| **Publisher** reviews and publishes the exact saved revision, approves or hides programmes and coupons | `content.test.js`, `pilot-phone.js`, `staff-postgres.js` | Recheck withdrawn and restored versions on a second device. Deny changing reviewed content and accessing rosters. |
| **Reception** imports stays, checks duplicates, looks up one guest, issues codes, manages tags and Klubi, opens ready local invitations | `pilot.test.js`, `pilot-phone.js`, `staging-postgres.js`, `surveys.test.js` | Check both shared hosts and shared Wi-Fi limits. Deny campaign editing, publishing and export. |
| **Export lead** sees campaign ID, mode and count and exports one campaign's numeric ratings only | `staff-privacy.js`, `pilot-phone.js` | Verify revocation while queued, empty columns, no identifiers or contacts in CSV. Deny editing and publishing. |
| **Local administration** retains event, date and delivery filters, daily charts, detailed results and spreadsheet-safe CSV | `surveys.test.js`, `survey-demo.test.js`, `phone-demo.js` | Keep these local controls out of restricted pilot roles. Check skipped ratings and denominators by delivery mode. |
| **Designated staging administrator** has reception, Klubi, guide editing, publication and dashboard on the granted hosts only | `shared-postgres.js`, [grant list](../postgres/staff.js) | Assert campaign and export denial on both hosts, one-sided grants and denied switch. No provisioning, infrastructure or customer permissions. |
| Readiness warnings, hidden text, translation review, memory, terminology, context, quality checks, AI Gateway suggestions and human acceptance | `readiness.test.js`, `translations.test.js`, `translation-profile.test.js`, `phone-demo.js` | Verify FI/EN staff layouts, SV overrides, provider outage, approved wording and safe inputs. No automatic publication. |
| Campus-bound PostgreSQL Content API, Pajulahti SQLite keys and Codex MCP pilot. Scoped read/search, validation, versioned draft patch, snapshots and staff-only undo | `content.test.js`, `mcp.test.js`, `assistant-edits.test.js`, `staging-postgres.js` | Exercise key rotation and concurrent edits. Deny integration access to staff actions, publishing, private records and other campuses. |

## Shared Klubi and integrity

| Preserve | Existing tests | Additional acceptance |
| --- | --- | --- |
| One stable ID, verified registration, sign-in, remember option, recovery, separate reception code and rotation, suspend/reactivate, tag and name changes | `shared-postgres.js`, `staging-postgres.js`, `coupons.test.js` | Simultaneous first registration on both hosts, recovery against an active challenge, suspended identity and revoked sessions after retry. |
| API and CSV preview and confirmation, duplicate skips, consent source and wording, optional grant and withdrawal | `shared-postgres.js` (1A), `staging-postgres.js` | Both directions now replay the original grant through both formats. Add mixed conflicting batches, simultaneous imports, withdrawn legacy mappings and a registration race. |
| Verified email change, fresh marketing choice, original ID, prior session revocation and history | `shared-postgres.js`, `staging-postgres.js` | Prove previous address denial, recovery and original receipts through both hosts after a change. |
| Neither guide can remove a shared member. Preserve code and email identities, withdrawal, both host sessions, legacy links and original campus receipts. Keep local removal rules. | `shared-postgres.js` (1B), `pilot-phone.js` (FI/EN, simulated shared dashboard), `staging-postgres.js`, `coupons.test.js` | Review the [shared restriction](../ops/SHARED_KLUBI.md#shared-membership-removal) on both protected phones with fictional records. Exercise removal requests only in disposable fixtures. Check approved erasure and restore separately. |
| Public, member, event and tagged eligibility, per-stay versus per-member use, cashier confirmation, time boundaries, duplicate prevention, original title, benefit and timestamp | `coupons.test.js`, `pilot-phone.js`, `shared-postgres.js` and [paired redemption](shared-redemption.js) (1C) | Verify first-writer rollback, repeated network loss and receipt integrity after independent restores. Preserve campus attribution even if both guides issue the same coupon number. |
| Shared `/use` on both hosts with equal offer numbers, two guest sessions, interrupted replies and valid retries. Preserve exact receipts after edits and offer removal. Deny a waiting caller after logout or loss of eligibility. | [Shared API fixture](shared-redemption.js) checks the stored rows, local wallet and both member and staff summaries. | Check the phone recovery flow when a confirmation and its subsequent wallet refresh both fail. |

Check [schema constraints](../postgres/shared.sql) and [migration rules](../ops/SHARED_KLUBI.md#transition-checks) against stored rows as well as HTTP results.

- Keep unique normalized member email and external ID. Resolve each legacy (campus, ID) explicitly. Preserve verified changes, account status, consent events and withdrawals. A stay confers neither membership nor staff access.
- Keep one member receipt per (campus, member, coupon), local stay receipts and the original snapshot without the shared code. Retain origin for event links and future purchases or rewards. A real purchase or reward ledger and verified till integration are outside the current product.
- Match environment, database, runtime and campus on checkout. Hold current grants through protected writes. Preserve separate host cookies, local stays, responses, drafts, media and service credentials. The local document called `shared` contains guide copy.
- Enforce one active invitation per stay and mode, one answer, valid claims and versioned plans. Keep publication and history atomic. Restore references, sequences and retirement constraints. Reconcile displaced IDs, erasures and consent before reopening any restored service.
- Ordinary stay removal revokes access and detaches existing answers. Operator erasure has a separate scope and review. Never use a shared member ID to erase a campus record.

## Delivery and operations

| Preserve | Existing tests | Additional acceptance |
| --- | --- | --- |
| SQLite startup, paused queue, shutdown, local fixtures, staged migrations, private routes, public conditional reads | `hosting.test.js`, `survey-demo.test.js`, `postgres.js`, `public.test.js` | Failure during checkout, cold starts, schema and binding mismatch. Never share-cache private responses. |
| Private uploads, WebP conversion, history access and approved asset boundaries | `blob-postgres.js`, `staging-postgres.js`, `customer-rehearsal.js` | Prove automatic original deletion and preserved referenced derivatives on both stores. |
| Local timer, optional SMTP, PostgreSQL outbox claims and retries, simulated email and restricted staging verification | `outbox-postgres.js`, `surveys.test.js`, `klubi-mail.test.js`, `klubi-templates.test.js` | Backlog, ambiguous responses, provider isolation, expired shared challenges and service outage. No real mail in tests. |
| Encrypted campus copies, separate readers, pinned receipts, history, media recovery, revoked access, erasure and watchdog | `backup-schedule.test.js`, `preview-verifier.test.js`, `recovery-postgres.js`, `production-postgres.js`, `staff-privacy.js` | Independent shared recovery, both restore skews, alternate keyholder, missed jobs and acknowledged external alerts. |
| Review PR, protected branch, exact revision approval, isolated packages and closed fallback | `preview.test.js`, `production-runtime.js`, `customer-rehearsal.js`, [review workflow](../.github/workflows/review.yml) | Require both CI jobs with separate authorization. Test preview-only file exclusions, all service revisions, old and new artifacts and denied configurations. |

## Visual reference procedure

Use identical seed data, browser version, fonts and clock for the comparison. For the 1A local sample, build `npm run build:vercel` with `VERCEL_ENV=production` locally and serve `dist-demo` on loopback. In fresh Playwright contexts use touch at 390 × 844 and desktop at 1366 × 900, scale 1, reduced motion and Europe/Helsinki at `2026-12-21T09:00:00Z`. Open `/{campus}/?lang={language}&ui={style}` for all 24 combinations. Check the document language, campus and style, wait for fonts and visible images, check overflow and unexpected requests, then capture the viewport. Compare against the last approved tree before accepting changed pixels.

The optional `CAPTURE=1` path in `guide.test.js` separately covers 40 FI/EN mobile views of the full app. Use a fresh output directory for each run. Keep these references local. Repeatable comparison automation, shared staff screenshots and real-device acceptance are still open.
