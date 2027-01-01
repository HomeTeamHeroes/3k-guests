# Kolmen kampuksen vierasopas

A Finnish, English and Swedish guest guide for Pajulahti and Kisakallio. The public guide and staff CMS run together as a Node.js application. React provides the screens, Express serves the site and API, and SQLite stores staff access, content and revisions. Use Node.js 24 or newer.

## Test a feature on Vercel

Sign in to Vercel to open either full preview. The [shared account rules](ops/SHARED_KLUBI.md) specify one Klubi database and one staff identity with MFA across both campuses. The protected guides use separate Neon databases for campus operations and a dedicated shared database for Klubi and staff access. Sign in on each host with the same identity and a fresh code. Each campus keeps its private images, test outbox and encrypted backups. Use fictional data for the exercises below. The customer environment is closed.

| Campus | Guest preview | Staff preview |
| --- | --- | --- |
| Pajulahti | [Guide](https://pajulahti-guide-stg-1228.vercel.app/) | [Admin](https://pajulahti-guide-stg-1228.vercel.app/admin) |
| Kisakallio | [Guide](https://kisakallio-guide-stg-1228.vercel.app/) | [Admin](https://kisakallio-guide-stg-1228.vercel.app/admin) |

Use these four bookmarks for day-to-day phone testing. The [paired workflow](.github/workflows/paired-preview.yml) on main publishes eligible owner updates to an open `review` → `main` PR after checks pass. Test and documentation changes alone leave the guides unchanged. For application changes, wait for **Paired development guides** to report both addresses updated at the expected commit. See [eligibility, retry and rollback](ops/STAGING.md#publish-a-reviewed-app-change). Merging into main still needs approval of the exact version and updates only the public sample. Customer access stays closed.

## Try Joulu Pajulahdessa with guests and staff

On your phone, open the Vercel review in [Finnish](https://3k-guests-git-review-jussi-saarinens-projects.vercel.app/demo/?lang=fi) or [English](https://3k-guests-git-review-jussi-saarinens-projects.vercel.app/demo/?lang=en). Sign in to Vercel if prompted. The interactive preview pairs the sample guide with the **Guests and surveys** workspace for Pajulahti. It uses fictional records in this browser only. Test invitations become available in the outbox when you open or refresh the demo after their scheduled time. No email is sent. Reset the samples to start over or bring expired stays up to date.

Run `npm run test:phone` to build and check this preview locally. The public [guest guide](https://3k-guests.vercel.app/) is separate from the protected survey preview.

### Coupons and Klubi

In the interactive demo, try **View public coupons**, then **Klubi sign-in → Try as member · Elin**. In the local server demo, use `elin.lind@example.com` and `0842084208420842`. Open the public view again to clear both demo sign-ins. Select Aino Aalto to see a participant coupon, or Leo Kivi for a different offer. The static Vercel sandbox stores all sample rules and tags in the browser so testers can play both roles. Use fictional data only.

On the Node app, open **Guests and surveys → Coupons** for the selected campus. Pick a publication date and time in Helsinki. The coupon appears at the start minute and disappears at the optional end minute. Leaving the end blank keeps it live until paused or removed. Times skipped by the spring clock change are invalid. A repeated autumn time uses its first occurrence. Uncheck **Enable scheduled display** to pause a coupon.

Open a coupon to read the terms and optional shared code. Show the screen to the cashier. The cashier checks the confirmation box and taps **Use coupon**. Closing or cancelling before that final tap leaves the coupon available. The receipt shows Helsinki date and time. Open **Used coupons** on the same campus to see receipts, newest first. The checkbox is a handoff to the cashier. The app does not verify staff identity or apply a discount at the register.

On the account-backed guide, everyone can see public offers. Sign in to Klubi to reveal the code and use a public or member coupon once per account. The server checks eligibility again, saves the time and keeps the original title and benefit without the shared code. Signing in to the same account on a new phone or after clearing browser data restores **Used coupons** with the original timestamps. A second valid confirmation returns the existing receipt, even when two phones confirm together.

If a confirmation is interrupted, check **Used coupons** on the original campus before trying again. An edited, expired or removed offer can reject the old confirmation while its original receipt remains in history. Shared Klubi history identifies each campus separately.

Event coupons are limited to one use per qualifying stay. A tagged offer uses the member if both the member and stay qualify. Deleting a local member or stay removes its receipts. Reception cannot remove a [shared Klubi membership](ops/SHARED_KLUBI.md#shared-membership-removal) from either campus. To issue a new use, create a new coupon.

The separate demos still keep public receipts in the browser. Earlier anonymous receipts cannot be attributed to a Klubi member and are excluded from account history.

| Audience | Who sees it |
| --- | --- |
| Public | Everyone on that campus guide, including signed-out visitors |
| Klubi members | Signed-in members, optionally filtered by membership tags |
| Event participants | Guests signed into a visible programme during their stay, optionally restricted to one event and stay tags |
| Tagged members or participants | A signed-in member or current participant with any selected tag |

Test one fictional member on both protected guides using the [shared account checks](ops/SHARED_KLUBI.md#phone-acceptance). In **Klubi**, staff can add a member and edit their tags. Give the personal code privately to its member. Use **Sign in or join Klubi → Use a reception code** for these memberships. **Replace code** ends their sessions. The local two-campus demo uses a shared fictional roster.

#### Self-service phone review

Sign in to Vercel and open [Pajulahti](https://pajulahti-guide-stg-1228.vercel.app/pajulahti?lang=en#coupons) or [Kisakallio](https://kisakallio-guide-stg-1228.vercel.app/kisakallio?lang=en#coupons). Choose **Sign in or join Klubi → Generate test address → Send code → Test inbox → Fill code → Verify and continue**. Enter a fictional first and last name and accept the test terms. Leave email marketing unchecked. You can change that preference under **Klubi** later. No postal address is needed for this rehearsal.

Copy your fictional address under **Klubi** for a second device. On the same campus, use **Sign in or join Klubi** with that address to keep both phones signed in. Imported test members also skip the form. Choose **Recover account** to end all previous sessions and retain coupon history. Reception-issued personal codes still use **Use a reception code**. See [member import and reception checks](ops/KLUBI.md).

Generated addresses use a simulated inbox. Anyone with preview access and the exact address can request a simulated code, so use fictional data. Only the [approved Brevo test mailbox](ops/KLUBI.md#brevo-phone-test) can receive real verification email when configured. Codes expire in ten minutes, allow five guesses and are replaced on resend. The default browser session expires on the server after 24 hours. **Remember this device for 90 days** is optional on personal devices. Sign out on shared devices.

The customer deployment keeps self-service disabled. Before enabling it, approve the transactional sender and retention policy, test delivery and abuse limits, and decide how to verify ownership of existing staff-issued accounts. Future account linking needs a separate data-sharing decision. No address is synchronized now.

Use **Guests** to assign tags to a stay or import an optional `tags` column, e.g. `vip|business`. Existing duplicate stays are skipped on import. Membership and stay tags never merge by email. Matching ignores case and needs one matching tag. Tags are internal staff data. The Node guest API returns only eligible coupons and omits the tags and targeting rules.

### Activity selector

Open **Guest → Plan your day** (**Vieras → Suunnittele päiväsi**). Pick a date and tap **+** to add an activity. Tap its photo or name for details, to move it to another available day, or to change a flexible start time. **My plan** shows the entire stay in chronological order. Export a calendar copy as an `.ics` file. Times use Helsinki time. Plans do not reserve places or check availability.

In **Admin → Programmes**, select an event and turn on **Activity selector** (**Aktiviteettivalitsin**). New events start with it off. Choose an activity from the published campus guide or create your own. Set a date or leave it blank for a daily option. Add instructions, a photo and a link if needed. Choose whether participants can adjust the start time, then save the programme. The six activities for Joulu Pajulahdessa are fictional examples.

The Node app keeps plans per stay and checks access on each save. Removing a stay deletes its plan. Switching off the selector hides the choices and keeps saved plans for later. The Vercel sample stores plans only in the current browser.

### Local server demo

After installing dependencies, run `npm run demo:surveys` and open [the interactive demo](http://127.0.0.1:4180/demo) in English or [the Finnish version](http://127.0.0.1:4180/demo?lang=fi). The launcher signs you into an isolated copy of the guest guide and admin panel. Use fictional data only.

1. Pick Aino Aalto and select **Open guest guide** to see her programme. For **Try manual sign-in**, enter `aino@example.com` and `241224122412`. The 24 sample stays include today in Helsinki.
2. Select **Survey** to complete one of five open invitations. Use **Admin** to check that the response count rose from 15 to 16 and the response rate from 75% to 80%. You can also edit programme content, inspect the outbox or export responses.
3. Two invitations are scheduled for later. Two more participants have no invitation yet. Choose **New invitation** and **JOULU26** to try scheduling for them.
4. Choose **Demo → Reset sample data** to restore the guests, programmes, invitations and feedback. Restarting the process also resets other guide edits.

The local demo listens only on 127.0.0.1. It uses in-memory SQLite, separate session cookies and a temporary upload directory. Your regular database and SMTP settings are ignored. Anyone on this computer can use the demo shortcuts while it is running. Stop a terminal session with Ctrl+C. Set `SURVEY_DEMO_PORT` to choose another port.

## Public test sample

Share [3k-guests.vercel.app](https://3k-guests.vercel.app/) with testers. This is the only public sample. It uses fictional Klubi data and saves coupon receipts in the current browser. Test account-based history across devices on the protected [campus previews](#self-service-phone-review).

Choose a campus and language to open the guide directly.

| Campus | Finnish | English | Swedish |
| --- | --- | --- | --- |
| Pajulahti | [FI](https://3k-guests.vercel.app/pajulahti/?lang=fi) | [EN](https://3k-guests.vercel.app/pajulahti/?lang=en) | [SV](https://3k-guests.vercel.app/pajulahti/?lang=sv) |
| Kisakallio | [FI](https://3k-guests.vercel.app/kisakallio/?lang=fi) | [EN](https://3k-guests.vercel.app/kisakallio/?lang=en) | [SV](https://3k-guests.vercel.app/kisakallio/?lang=sv) |

New guests at Pajulahti and Kisakallio start in Glass in Finnish, English and Swedish. The style bar above the campus picker and both home pages offers Glass and Classic. The static demos show this bar by default. The guest header keeps the full logo, search and language controls together on mobile.

Guest links use [reviewed destinations](src/guestLinks.js) in the selected language when available. Swedish falls back to English, then Finnish. An EN or FI badge identifies a different destination language. Check the actual page, campus and product before adding a translation. The [demo photo list](scripts/demo-photos.json) records the sources and translated descriptions of the extra images.

The guest language selector includes FI, EN and SV on the public sample, the Node server and draft previews. The [Swedish dictionary](scripts/sv.json) uses the English sample text as keys. The demo build checks for missing translations. Staff can edit all three languages. An explicit Swedish translation takes precedence over the dictionary. Clearing the Swedish field marks it missing and lets guests see English, then Finnish.

The public demo uses the repository’s sample content and bundled photos. Times and upcoming cards follow the Helsinki calendar. The Services shortcut replaces the map. The demo has no staff screens, map pages, API, database or uploads. External links, calls and email links still go to their real destinations. This is a design preview. Confirm schedules and photo reuse before using it as a production guest guide.

Run `npm run build:demo` to create `dist-demo/`. Set `DEMO_BASE_PATH=/` for the Vercel layout. The default `/3k-guests/` path is still tested locally. Each guest page supports direct links and refreshes. GitHub Pages and its [publishing workflow](.github/workflows/pages.yml) are disabled.

### Phone reviews before merging

Bookmark [Pajulahti](https://3k-guests-git-review-jussi-saarinens-projects.vercel.app/pajulahti/?lang=fi) and [Kisakallio](https://3k-guests-git-review-jussi-saarinens-projects.vercel.app/kisakallio/?lang=fi) on your phone. Sign in to Vercel if prompted. Both links open in Finnish. Use the language selector for English and Swedish.

1. Push changes to [review](https://github.com/HomeTeamHeroes/3k-guests/tree/review). Vercel builds the same read-only demo at the site root and updates both bookmarks after a successful deployment.
2. Open a pull request from `review` to `main`. [Review CI](.github/workflows/review.yml) runs on opening and on each update. **Guestbook tests** exercise the app and the `/3k-guests/` sample with `npm run verify`, then the interactive preview and Klubi gallery with `npm run test:phone` (`VERCEL_ENV=preview`). To repeat the final check, set `VERCEL_ENV=production` and `DEMO_BASE_PATH=/` in the test shell. Run `npm run build:vercel` over the preview, then `node --test tests/demo.test.js`. **PostgreSQL guide workflows** include the [arrival and storage rehearsal](ops/ARRIVAL_LOAD.md) for both campuses on disposable databases.
3. Verify that the protected preview serves the latest `review` commit. Share the phone links for both campuses, the commit ID and what to test. **Wait for the user's explicit approval of that version.** Leave auto-merge off. If the changes are revised, share the updated preview for a fresh review.
4. After approval, confirm the pull request still points to the approved commit and the checks pass. Merge into `main`. Verify that [the public sample](https://3k-guests.vercel.app/) opens without sign-in and the review links still require Vercel access. Keep the `review` branch for the next round and sync it with `main` before starting new work. See the [repository instructions for Codex](AGENTS.md).

Develop the public sample in this repository. Keep the Vercel build filter aligned with `vercel.json` so only `review` and `main` build. Only the production domain should be public. The protected preview includes a browser-only survey sandbox. The static production build excludes it. The customer domain, reviewed live content and production account database are separate launch decisions.

### Oma Klubi in the phone demo

Tap **Klubi**, **Club** or **Klubb** in the bottom bar to open Oma Klubi as Elin Lind, a fictional member. The home card and Services directory open the same dashboard. Switching languages keeps the current campus, demo account and coupon state.

| Campus | Finnish | English | Swedish |
| --- | --- | --- | --- |
| Pajulahti | [FI](https://3k-guests.vercel.app/pajulahti/oma-klubi/?lang=fi) | [EN](https://3k-guests.vercel.app/pajulahti/oma-klubi/?lang=en) | [SV](https://3k-guests.vercel.app/pajulahti/oma-klubi/?lang=sv) |
| Kisakallio | [FI](https://3k-guests.vercel.app/kisakallio/oma-klubi/?lang=fi) | [EN](https://3k-guests.vercel.app/kisakallio/oma-klubi/?lang=en) | [SV](https://3k-guests.vercel.app/kisakallio/oma-klubi/?lang=sv) |

Tap the card, purchase total, coupons or booking for details. Each campus has its own sample benefits. To try the cashier step, check **Olen myyjä ja vahvistan käytön**, then tap **Käytä demokuponki**. Open **Käytetyt kupongit** to see when each coupon was used.

After signing out, choose **Kokeile demoa**, **Try the demo** or **Prova demon** to return directly to Elin’s account with your coupon history intact. You can also try the simulated email sign-in. No credentials are collected, no email is sent and the sample coupons have no value. Sign-in stays in the current tab. The membership link below the demo opens the official Finnish website.

The demo saves coupon IDs and timestamps in this browser on this device. Reopen the same site in the same browser to see them under **Käytetyt kupongit**. Times use Helsinki time. Private browsing, blocked storage or clearing site data can remove this history. **Palauta demo** clears it and restores the sample benefits for both campuses.

## Start locally

Run these commands in the project directory on a fresh checkout.

```sh
npm ci
npm run build
npm start
```

Open [the campus picker](http://127.0.0.1:4173/), [Pajulahti](http://127.0.0.1:4173/pajulahti), [Kisakallio](http://127.0.0.1:4173/kisakallio) or [staff administration](http://127.0.0.1:4173/admin). For code changes, use `npm run dev` in place of the production server. The development server is intended for local use only.

On first start the server creates `data/guide.sqlite`, `data/uploads/` and a private, one-use code in `data/admin-setup.txt`. Only someone with access to that file can initialize the staff account. Paste the code into **Asennuskoodi / Setup code** at `/admin`, choose a password of at least 12 characters and store the password privately. Setup removes the code file. This version has one staff account and eight-hour sessions. To recover access, stop the server, run `npm run admin`, then restart. This invalidates the old password and all sessions and issues a new setup code. Content is preserved.

## Content API for Pajulahti

The Node app serves the pilot at `/api/content/v1`. It starts with no keys. The survey demo and static builds have no Content API. Staff still use their usual sign-in, preview and publication controls.

The [Pajulahti MCP pilot](mcp/README.md) uses **Codex only**. Activation for Claude Code and GitHub Copilot is deferred. Codex uses a scoped Content API key to search guide content and prepare version-checked drafts. Staff retain control of publishing and recovery.

### Manage connections on the server

Start the updated app once to create the key table. Run these commands in the project directory with the same `DATA_DIR` as the server. They use the existing SQLite database without starting another web server or mail queue.

```sh
npm run content-key -- create "Published guide"
npm run content-key -- create "Pajulahti reviewer" --draft --days 7
npm run content-key -- create "Pajulahti editor" --draft-write --days 7
npm run content-key -- list
```

Choose one key per connection. Keys expire after 30 days by default. Use `--days` to choose 1–90 days. The updated server preserves existing keys and keeps their permissions unchanged.

| Create option | Permissions | Access |
| --- | --- | --- |
| Default | `content:read` | Read the published guide |
| `--draft` | Also `draft:read` | Read the entire saved draft, including hidden and unreleased content |
| `--draft-write` | Also `draft:read` and `draft:write` | Read, validate and edit the saved draft |

The create command displays the bearer token once. Store it privately in the integration's secret store. Keep it out of source control, browser code, logs, chat and URLs. Only a hash is stored in SQLite. Give the integration access to the API only and keep the server filesystem, administration cookies and database private. Use HTTPS beyond loopback.

To rotate a key, create its replacement, switch the client and revoke the old numeric ID from `list`. For example, `npm run content-key -- revoke 3` revokes key 3 immediately. Keys are independent of staff passwords and sessions. Revoking a key leaves other connections and staff access unchanged.

### Read guide content

Send `Authorization: Bearer <token>` on every request. Staff cookies cannot authorise these routes. This PowerShell example uses a token already supplied through the process environment.

```powershell
$base = 'http://127.0.0.1:4173/api/content/v1'
$headers = @{ Authorization = "Bearer $env:GUIDE_CONTENT_TOKEN" }
Invoke-RestMethod -Uri "$base/scopes" -Headers $headers
Invoke-RestMethod -Uri "$base/pajulahti/live" -Headers $headers
```

| GET path | Permission | Response |
| --- | --- | --- |
| `/scopes` | Active key | `scopes` with the authorised campus ID and permissions |
| `/pajulahti/live` | `content:read` | `scope` and `live`, matching the guest guide with Swedish fallback and photo restrictions |
| `/pajulahti/draft` | `draft:read` | `scope`, the editable FI, EN and optional SV `draft` and its current integer `version` |

### Edit the saved draft

Only a key created with `--draft-write` can use these operations. Both take the same JSON body with `Content-Type: application/json`.

| Method | Path | Effect |
| --- | --- | --- |
| POST | `/pajulahti/validate` | Check the version and the entire proposed batch without saving |
| PATCH | `/pajulahti/draft` | Apply all changes in one version-checked save |

Read the current draft first. Use its integer `version` and the IDs from the document. For example, if the draft is at version 12, this batch updates one English section title and one bilingual breakfast exception.

```json
{
  "version": 12,
  "changes": [
    { "pageId": "home", "sectionId": "today", "field": "title", "value": { "en": "Today's meals" } },
    {
      "pageId": "home", "sectionId": "today", "itemId": "breakfast",
      "field": "exceptions", "date": "2027-01-04",
      "value": { "fi": "8.00–10.00", "en": "08:00–10:00" }
    }
  ]
}
```

Use `pageId` for an existing page, add `sectionId` for a section and add both `sectionId` and `itemId` for a card. Text values accept any combination of `fi`, `en` and `sv`. Omitted translations stay unchanged. For a new date exception or an optional field, the missing translation starts empty.

| Field | Where it applies | Value |
| --- | --- | --- |
| `title`, `body` | Pages, sections and cards | Translated text |
| `cta` | Linked carousel and feature cards | Translated button label |
| `from`, `until` | Stay, Today, carousel and feature cards | ISO date or an empty string to clear |
| `eventStart` | Event cards | ISO date or an empty string to clear |
| `times` | Scheduled Today rows and activities | Translated text with `day` set to `daily` for a daily schedule or `mon` through `sun` for a weekly schedule |
| `exceptions` | Scheduled Today rows and activities | Translated text with `date` set to the ISO date to add or update |

Send 1–100 changes per batch, up to 256 KiB. Specify each field once per target and day or date. Whole documents, array positions, new cards, deletions, links, media, map edits and visibility toggles are outside this API. The server rejects oversized batches and drafts that would exceed the staff editor's 3 MiB submission limit with HTTP 413.

Successful requests return `scope`, `version`, `saved` and a list of changed fields in `changes`. A patch that changes content advances the version once. Validation and unchanged patches return `saved: false` and leave the version alone. Staff saves, publications and restores use the same version counter.

Older guides can show updated starter labels, navigation and schedules when read. Content API and MCP edits leave those defaults out of storage and write only the requested changes. If an edit needs a card or schedule that exists only in the displayed guide, or would affect another displayed field, validation and saving return HTTP 422 with `legacyConflict`. The whole batch stays unsaved. Staff can review the affected content in the editor before deciding whether to save the full draft.

**If the server returns HTTP 409**, another save has changed the version. Read the draft again, review any overlap and rebuild the batch. Never retry by changing only the version. A successful validation does not reserve the draft.

Save pending staff edits before asking a tool to edit. Only staff can review snapshots, undo changes, publish or restore. Integration keys also exclude private file downloads, other campuses, shared labels, guest records, surveys, coupons and email operations.

Missing, invalid, expired and revoked keys return HTTP 401. Insufficient permissions or an unauthorised campus return 403. A missing target or route returns 404, an unsupported method 405 and an invalid batch 422. Any failure leaves the entire draft unchanged. Responses use `Cache-Control: no-store`. Run `node --test tests/content.test.js` to exercise the API and key commands in a temporary database.

### Review and undo assistant edits

Each Content API save that changes the Pajulahti draft records the exact stored draft JSON in a private snapshot. The save and snapshot commit together. Validation, unchanged requests and failed edits create no snapshots. Earlier snapshots retain the data captured at the time. The SQLite database and its backups contain unpublished content. Snapshots have no automatic expiry.

1. In **Pajulahti**, open **Assistant edits / Avustajan muutokset**. If the editor reports a newer draft, copy any unsaved text before choosing **Reload draft**. Reloading requires confirmation when there are unsaved changes.
2. Select an edit to see its API key label, Helsinki time, draft versions and the before and after values for each changed field and language. Use **Preview** to check the current saved draft as a guest would see it.
3. To keep the edit, continue editing or publish when ready. To reverse it, save your own changes first, then choose **Undo changes / Kumoa muutokset** and confirm. Undo creates a new draft version. With no intervening edits, it restores the exact original draft in one step, even on older guides. If other edits remain, it preserves them, including changes to the other language. Guests see no change.
4. If the draft version has changed, reload and review it again. If a changed value now differs, its target was removed or undo would make the draft invalid, the whole undo is blocked. Check the current values and correct the draft manually, or undo a newer overlapping assistant edit first.

Publishing or restoring a publication closes the outstanding edits. Their comparisons remain available. **History** still restores a previous publication to the draft. To test the staff workflow and API together, run `npm run build` then `node --test tests/content.test.js tests/assistant-edits.test.js`.

## Guestbook

Each campus home page opens with a welcome photo, check-in and checkout, reception, Wi-Fi and dining. Guests can swipe through cards, use the arrows and dots or press the left and right arrow keys on a carousel.

The header search finds services, cards, linked pages and meal times in all three languages. It recognizes everyday terms such as *parkki*, *gym hours* and *medlemsförmåner*. Check-in and checkout results show the same times as the home page for the current Helsinki date. Tap a time to open the stay panel. Wi-Fi searches lead to the campus Wi-Fi page, with the first line of its description as the answer. Put the network name and password instructions together on that line.

Use Back to return to the same search. Switching languages keeps the current reading position and selected card. A search result can open a specific card, such as [public swimming at Pajulahti](http://127.0.0.1:4173/pajulahti#activities/swim). Map links still open the interactive map directly.

The bottom bar has four shortcuts in order — **Home, Getting here, Contact and Club**. Tap Home or the logo to return to the top of the current campus guide in the selected language. The back arrow returns to the previous screen or goes home after direct entry. **Campus website** opens the official campus page from both Services and Contact. Club opens the campus membership section on the Node server and the Oma Klubi dashboard in the static demos.

**Saapuminen / Getting here** and the **Arrival and parking** tile in Services open the same directions, parking and reception information. The banner opens Google Maps with the campus address as the destination. This external link also works in the Pages demo, which still omits the interactive campus maps. Menus, tickets, timetables, surveys and reporting forms open external services. Some linked services are available only in Finnish.

When the activities or events carousel has more than one card, **Näytä kaikki / Show all / Visa alla** opens a list of the same cards. Choose an activity to jump to its card or an event to open its official page. Closing the list without choosing keeps the current card in view.

### Shared guest design

To compare styles on the local Node server, open [Pajulahti](http://127.0.0.1:4173/pajulahti?lang=fi) or [Kisakallio](http://127.0.0.1:4173/kisakallio?lang=fi). The browser remembers the selected style across visits, campuses and languages. Links with `ui=classic` or `ui=glass` override the saved style for that link and subsequent navigation. If browser storage is unavailable, the controls still work during the visit. Staff previews leave guest preferences untouched.

In the staff editor, choose **Shared content → Show style bar** (**Yhteinen sisältö → Näytä ulkoasupalkki**). This switch starts on. Use **Preview** to check the campus picker, then **Publish** to apply the setting to the picker and both campus home pages. Guests cannot dismiss the bar. Hiding it preserves existing style choices.

The language selector changes the guest copy and local formatting. Both styles use the shared layout in `src/hybrid.css`. The style banner and Glass rules are in `src/glass.css`. The [design archive](design-archive/README.md) includes the previous Finnish glass design, English white design and the former green Kisakallio theme, with a mobile preview and instructions for reuse.

| Campus | Finnish | English | Swedish |
| --- | --- | --- | --- |
| Pajulahti | [Home](http://127.0.0.1:4173/pajulahti?lang=fi) · [Map](http://127.0.0.1:4173/pajulahti/map?lang=fi) | [Home](http://127.0.0.1:4173/pajulahti?lang=en) · [Map](http://127.0.0.1:4173/pajulahti/map?lang=en) | [Home](http://127.0.0.1:4173/pajulahti?lang=sv) |
| Kisakallio | [Home](http://127.0.0.1:4173/kisakallio?lang=fi) · [Map](http://127.0.0.1:4173/kisakallio/map?lang=fi) | [Home](http://127.0.0.1:4173/kisakallio?lang=en) · [Map](http://127.0.0.1:4173/kisakallio/map?lang=en) | [Home](http://127.0.0.1:4173/kisakallio?lang=sv) |

## Staff workflow

1. Choose Pajulahti, Kisakallio or shared content. Switch the editor language with FI or EN. Edit FI, EN and SV together. The [translation review](#review-guide-translations) flags missing and outdated translations. The guest app falls back to the available language.
2. **Pages and cards** contains pages, nested sections, buttons, notices and schedules. Expand a row to edit it. Use the arrows to reorder. Duplicates start hidden. The home and map routes are permanent. The first page is the campus guestbook. Edit the welcome photo and title there. The page description appears as a closing message under the cards.
3. **Campus and menu** sets the cover image, campus name, city, reception phone and email and bottom navigation. Select the Reception link type for a button that should follow contact changes. **Shared content** controls the common logo and interface labels.
4. **Map points** lets you add a point by clicking the map, move it by dragging, or pick it from the list. New points are hidden until you use the eye control. Verify the location, all three languages, photo and links before showing it. Only enter GPS coordinates confirmed independently, in latitude, longitude order. Pin positions are fractions of the artwork width and height. When changing the artwork, preview the alignment of all pins. **Map legend** edits categories used by the map, directory and filters.
5. **Media** accepts JPEG, PNG, WebP and AVIF up to 16 MB. Files are re-encoded as WebP. Focal points and cropping are non-destructive. Replacing an image updates all its references in that campus. Removing or hiding referenced items can remove related links from the guest guide. The editor warns before deletion. Hidden places, sections, pages, menu items and cards are omitted from the public response.
6. **Save draft** keeps changes private. **Preview** saves pending changes and opens a signed-in preview of the saved drafts in phone or desktop size. Switch languages inside the preview to compare the same page or map point. **Publish** updates only the selected campus or the shared labels. Refresh a guest session to see the result. **History** restores a prior publication to the draft. Publish again to make it live. Concurrent edits are checked using a version number.
7. **QR codes** generates a PNG for any published page or map point. Use the final HTTPS origin and test on a guest phone before printing. A loopback link only works on the computer running the app. A direct link such as [Pajulahti Hall in English](http://127.0.0.1:4173/pajulahti/map/hall?lang=en) bypasses campus selection. Campus and language preferences are stored on the device.

### Check content readiness

Open **Sisällön tarkistus** (Content readiness) in the staff editor or visit `/admin/readiness`. Work on the selected campus or its shared labels. The list includes unsaved changes in this editor. Counts describe tasks, so a single card can appear in more than one category. Search by heading or text, filter by language and open a task to find the affected field. Return to the list to check the result, then save and preview using the usual controls. Publishing remains a separate action. Publishers can review the translations without changing them.

The report uses Helsinki dates and includes each card through its final display day. Check past event starts without an end date, old opening-hour exceptions, missing photos and placeholder references. Cards without a dedicated photo can inherit an image. Language checks include hidden drafts. Other checks consider visible content. The pilot excludes the campus map. The link check covers syntax, visible destinations, reception contacts and event page rules. Staff still need to open external websites, confirm facts and review image rights.

Try the [protected phone exercise](https://3k-guests-git-review-jussi-saarinens-projects.vercel.app/demo/app/admin/readiness/). Enter a fictional reception email for Pajulahti, return to the list, then switch to Kisakallio. Check that the second campus still needs its own email. Select Swedish and open a translation task. Changes stay in this tab until reload.

### Review guide translations

1. In **Translations** (Käännökset) choose a campus or shared content. Each language shows the number of filled fields with no outstanding review flag. Search any language or filter for missing copy and Finnish changes. Optional fields that are blank in all languages are excluded. The list includes hidden drafts.
2. Editing Finnish flags existing English and Swedish text. Edit each translation or confirm that it still fits. Existing dictionary matches are shown for legacy fields. New guest fallback text never counts as a completed translation.
3. For public guide copy only, select **Translate with AI** on an individual field or **Draft with AI** on the current results page. The latter requests up to eight visible Finnish texts with missing or outdated translations, up to 8,000 characters in total. Check the names, times and instructions before accepting each suggestion. You can edit or dismiss it. The model cannot save or publish.
4. Save the draft, open **Preview** and switch between FI, EN and SV. A publisher can inspect the same review list read-only before approving the saved version. Outstanding flags are warnings. Refreshing a guest page shows the last publication.

#### Translation settings and memory

Open **Translations → Translation settings** as an editor. In **Shared content**, set the organisation background, preferred English and Finland Swedish style, official FI/EN/SV names and terminology. Use the same spelling in all three columns for a protected name. In each campus guide, add local context and overrides. Blank guidance inherits the shared draft. A local Finnish entry replaces a matching shared entry. The hosted databases are isolated. Maintain the same organisation defaults in each installation.

Use **Three-Campus Sports Institute** in English and **Kolmen kampuksen urheiluopisto** in Finnish and Swedish. Use **Pajulahti** and **Kisakallio** on their own, including in English and Swedish sentences. Keep the sign name for each facility and add a short translated description on first mention.

The [official logos](assets/brand/logos/) include the institute SVGs in Finnish and English and the transparent campus PNGs in white and dark lettering. Both guides, surveys and staff screens use the English institute logo for English and the Finnish one for Finnish and Swedish. White artwork goes on dark backgrounds and colour artwork on light backgrounds. An uploaded custom guide logo still takes precedence. The campus selector and welcome titles use the white campus wordmarks over photos. Custom headings and programme titles stay as text.

Use only public wording. A request sends the selected Finnish text with its scope, field type, short eligible Finnish headings, background, style guidance and matching terms and names. Unsaved settings apply immediately. The contact and code filters are safeguards, not a guarantee. Never enter private notes. **Save draft** keeps settings and memory with the versioned guide. Restoring a published version also restores its settings and memory. Guests and Content API readers never receive them.

Choose **Approve for reuse** on a reviewed, complete field. An exact Finnish match in that document and field context offers the stored wording locally. Choose **Use EN** or **Use SV**, edit it, or update the memory. **Translation memory** lists approved pairs and lets you forget them. The 200-entry limit applies per document. Automatic suggestions never add entries. Memory is excluded from model requests.

Filter by **Quality warnings** to review numbers, dates, times, prices, percentages, placeholders, line breaks, names and terminology. Differences in figures, units or placeholders disable one-click acceptance of that suggestion. Check legitimate formatting differences manually. These checks cannot verify meaning or safety.

Try the [phone exercise](https://3k-guests-git-review-jussi-saarinens-projects.vercel.app/demo/app/admin/translations/) with two saved AI responses. It uses no service credentials, sends no requests to a model and resets on reload.

**Configuration.** The Astra integration requires [paid AI Gateway access](https://vercel.com/docs/ai-gateway/pricing). Verify access before switching either [protected campus preview](ops/STAGING.md). The guide uses the project's [Vercel deployment identity](https://vercel.com/docs/ai-gateway/authentication-and-byok) for OpenAI [GPT-6.3 Astra](https://vercel.com/ai-gateway/models/openai/gpt-6.3-astra) through AI Gateway. Requests use low reasoning effort and an 8,000-token completion limit, including reasoning. A local server can use a server-only `AI_GATEWAY_API_KEY`. Never use a Vite variable or commit a key. Translation requests require an editor session and the correct campus. A server instance permits up to ten requests per session per minute. This is a burst limit. Monitor gateway usage and set a project budget before wider use. Closed production, hosted SQLite and the local survey demo have no live translation service.

Each request sends the selected Finnish strings and their positions. Never include personal details, credentials, codes or private information. The filter rejects common contact details, links and long numeric codes, but cannot detect all private text. Keep real data out of rehearsals and review provider handling with the owner before launch. Manual editing works without a provider.

### Editing the guestbook

- **Courses and events** is maintained manually for each campus. Link each card to the full event page on the website. Use **Katso tapahtuma / Event details** for the button. The calendar card opens the full event listing. Staff can save an unfinished draft, but visible events need web links before publication. See [Future plans](FUTURE_PLANS.md) for later work.
- **Stay information** supports a background photo, time highlights, information rows and buttons. A reception contact can display the number saved in **Campus and menu**. Keep this section first to include it in the welcome area. Wi-Fi appears with reception in the stay panel.
- **Today** follows Helsinki time. Below the meal preview, the guide features an ongoing event or a current or upcoming timed activity. For activities, use a time range followed by an optional access note, such as “07:00–21:00 · room key required”. When neither is available, the next meal or open café can appear instead. **Show full day** opens the meal schedule, ongoing events, activity times and reception contact. The dining page shows the same meal times with a Monday–Sunday date range, dated exceptions and a link to call reception when available.
- **Notices** are Today rows without hours. Use the AlertCircle icon for amber exceptions and an info icon for turquoise announcements. Put the key change in the title and supporting information in the body.
- **Activity cards** can have one daily value or seven weekday values under **Today and search results**. Use **Date overrides** for closures or holiday hours, just as on meal rows. Enter a short access or booking instruction when no hours are confirmed. An empty weekday skips that activity in Today. Select **Exclude from Today** to remove the schedule.
- **Events** can appear in the carousel before they happen. Set **Event starts (Today)** to the first actual day and **Show through** to the final day. With only a start, Today lists the event on that day alone. Leave the start blank to keep it out of Today.

The sample activity schedule uses the published [Pajulahti pool](https://www.kolmekampusta.fi/fi/meista/tilat/pajulahden-uimahalli), [Pajulahti saunas](https://www.kolmekampusta.fi/fi/meista/tilat/pajulahden-rantasaunat), [Kisakallio sauna](https://www.kolmekampusta.fi/fi/meista/tilat/kisakallion-rantasauna) and [equipment rental](https://www.kolmekampusta.fi/fi/vapaa-aika/aktiviteetit/valine-ja-kenttavuokraus) information. The demo has no live availability feed. Check seasonal and holiday changes before publishing.
- **Swipe cards** groups related information such as room amenities or activities. When any currently visible card has a photo, **Automatic** fills the remaining cards using a linked destination, a matching campus photo, the section or campus cover, or the first available photo in the slider. Choose a specific photo to override it. The original card records stay unchanged. Slides without any photos in the group remain text-only. **Feature cards** shows every card in the section at once. Set the icon, photo, three-language title and text, link and button label for each card. To make a section searchable, add a card under **Services** and choose **Home section** as its link type.
- Use **Show from** and **Show through** to limit the dates of a stay card, notice, event or offer. Both dates are inclusive and use Helsinki time. The display filters apply to published cards already sent to the browser. Keep confidential or unreleased material in a draft.
- The local upgrade replaces only untouched starter documents at version 1 and retains the previous version in **History**. Existing edited campuses keep their content and can add the new sections using **Pages and cards**.

## Participants and guest surveys

The [PostgreSQL pilot](postgres/README.md#staff-access) uses separate staff accounts, exact-email lookup, publisher approval and aggregate reporting. Only an export lead can download a campaign's numeric ratings. Follow the [phone exercise for both campuses](ops/PILOT.md). On the day of the session, run `npm run pilot:roster -- pajulahti` or `npm run pilot:roster -- kisakallio` for a separate fictional CSV per group. The local SQLite walkthrough below uses its single development account.

To rehearse with automation, [configure a disposable PostgreSQL 18 cluster](postgres/README.md#run-the-contracts), run `npm run build` and then `npm run test:pilot-phone`. The two campus tests use separate databases and a local test outbox. They cover reception, marketing, publisher approval and export permissions. Staff still need to try their own phones on campus.

On the Node server, choose a campus at [/admin](http://127.0.0.1:4173/admin) and open **Osallistujat ja kyselyt / Guests and surveys**. This workspace saves separately from guide drafts and publication history. The Vercel demo has no access to the server's data. When a participant opens the guide, the front-page hero shows the programme name and the photo of a matching event, falling back to the campus cover.

1. In **Guests**, download the CSV header or paste a table with headers. Choose **Check list** and review the number of new and duplicate stays before importing. The following fictional row illustrates the format.

   ```csv
   email,checkIn,checkOut,eventCode
   aino@example.com,2026-12-23,2026-12-26,JOULU26
   ```

   The importer accepts UTF-8 comma, semicolon or tab separated files with up to 5,000 stays per import. Finnish headers such as `sähköposti,saapuminen,lähtö,tapahtumakoodi` and dates such as `23.12.2026` work too. A blank or omitted event code works for survey-only stays. An optional tags column accepts vip, business, staff, group-a and group-b separated by pipes. Names, unknown columns, arbitrary tags and invalid rows block the whole import. The same campus, normalized email, dates and event code count as one stay. Importing again skips matching stays. Remove incorrect stays before importing corrections.
2. In **Programmes**, select an imported code or enter one, such as `JOULU26`. Name the event **Joulu Pajulahdessa** and enter the participant instructions in Finnish or English, with optional translations and an HTTPS link. Use a distinct code per event. Saving a visible programme makes it available immediately. Public event cards are edited separately.
3. Use **Guests → Show code** to give the individual guest their private code at reception. On the campus home page, open **Oma kurssi tai leiri / My course or camp** and enter the listed email and personal code. The event code groups guests and does not grant access. Access requires a visible programme and a current stay, including arrival and departure days in Helsinki. The session lasts up to 24 hours. Guests can sign out on shared devices.
4. In **New invitation**, select the event, optional check-out range and message language. Review the subject and body. The system fills the guest and event fields and appends a private survey link. Choose a fixed day or 0–90 days after each check-out, and a Helsinki time. **Preview invitation** shows the audience size, skipped stays, overdue count and one personalized sample. Confirm to queue that snapshot. Later imports need a new campaign. A stay can receive one uncancelled invitation per mode.
5. **Local test** is the default. It sends no email. To try the whole flow with fictional data, choose a past fixed date and **Schedule test**, then **Outbox → Open invitation**. Use **Refresh** to see a queued invitation become ready. Each link accepts one response within 30 days. Cancelling a campaign cancels pending and failed invitations and revokes unanswered local links. It cannot recall sent email.
6. **Results** separates local tests from email campaigns. Filter by campaign, event or check-out dates. The response rate uses released test links or SMTP-accepted messages. Overall satisfaction counts ratings of 4 or 5. Skipped category ratings are excluded. NPS uses the percentage scoring 9–10 minus the percentage scoring 0–6. Daily counts use Helsinki dates. The local CSV contains filtered ratings and reporting metadata. The pilot export contains only the five numeric rating columns.

Responses are linked to invitations. Keep the database, backups, access codes and exports private. Removing a stay deletes its email and personal code, ends access and cancels pending invitations. Existing answers, event code and departure date remain for reporting. The survey accepts structured ratings only. The privacy owner must propose handling of historical comments and retention before using real lists.

### Optional mail delivery

There is no Brevo integration. The Node process checks due items at startup and every 30 seconds, including overdue items after downtime. Keep one server running with persistent storage. With no SMTP configuration, only the local outbox is available. Local campaigns remain local even if SMTP is enabled later.

To enable real delivery through your own SMTP relay, set `SURVEY_SMTP_HOST`, `SURVEY_FROM` (sender email), and `SURVEY_ORIGIN` (the public HTTPS origin of the Node app without a trailing slash). Set `SURVEY_SMTP_USER` and `SURVEY_SMTP_PASS` if required. Port 465 uses TLS by default. Set `SURVEY_SMTP_PORT` for another port with STARTTLS. Restart the server and explicitly choose **Email (SMTP)** for a new campaign. Only import recipients intended for the survey. Check the preview and immediate count before confirming. Failed or interrupted sends require a manual retry after checking relay acceptance. SMTP acceptance does not confirm inbox delivery.

## Hosting and backups

### Rehearse Pajulahti hosting locally

Ordinary `npm start`, `npm run dev` and the demos keep their existing local behavior with hosting variables unset. `GUIDE_ENV=staging` or `GUIDE_ENV=production` selects the single-campus server. `NODE_ENV=production` also selects production when `GUIDE_ENV` is absent. Both hosted modes require a built frontend, enforce secure cookies and reject development and demo flags.

Use a private, empty directory for a new environment. The following PowerShell example creates an isolated local rehearsal. Use a fresh terminal so the hosting variables stay separate from the regular staff workspace.

```powershell
npm run build
$env:GUIDE_ENV = 'staging'
$env:HOST = '127.0.0.1'
$env:PORT = '4174'
$env:SURVEY_QUEUE_PAUSED = '1'
$env:DATA_DIR = (New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))).FullName
npm run storage:init
```

Initialization creates only the Pajulahti and shared starter documents, database identity, uploads directory, private staff setup file and completion marker. It exits without opening a port or sending mail. It refuses to overwrite an existing store. Save the printed `GUIDE_STORAGE_ID` in the environment's runtime settings. The identifier binds a specific store to its environment. Staff still use the separate one-time code in `DATA_DIR/admin-setup.txt`.

```powershell
$env:GUIDE_STORAGE_ID = (Get-Content -Raw -LiteralPath (Join-Path $env:DATA_DIR '.guide-storage.json') | ConvertFrom-Json).id
npm start
```

Only read the identifier from the newly initialized directory **once**. On restarts, reuse the saved identifier. Reading it from whatever volume happens to be attached on every start would defeat the check. For real hosting use a persistent volume outside the public folders, a unique identifier per environment, and HTTPS. Never point initialization at the existing two-campus data. Content transfer and backup automation are separate steps in the [hosting plan](PRODUCTION_HOSTING.md).

Hosted startup checks the directory, marker, database identity, required guide records, staff access and upload writes before normal schema setup. A second hosted server cannot take ownership while the first is running. Stop the server before using `npm run admin`. Keep the same environment variables for administrative commands. A failed check calls for inspecting the volume or recovering a verified backup. Keep the original data intact.

| Operational control | Behavior |
| --- | --- |
| `GET /healthz` | Liveness. Returns HTTP 200 while the server responds. |
| `GET /readyz` | Readiness. Returns HTTP 200 for a usable store or 503 if storage checks fail. Both probes return a short status with caching disabled. |
| `SURVEY_QUEUE_PAUSED=1` | Disables SMTP setup, automatic recovery of interrupted sends, scheduled ticks and immediate delivery. Local invitations may be scheduled and remain pending. Restart with `0` to resume after reconciliation. |
| `SIGTERM` or `SIGINT` | Stop accepting requests and claiming invitations. Drain current requests and the active delivery, then close SQLite. Allow more than 25 seconds before a supervisor kills the process. A timeout exits with an error. Check relay acceptance before retrying an interrupted send. |

Use `npm run verify` for the application, demo and hosting tests. For the hosted checks alone, run `npm run build` then `node --test tests/hosting.test.js`. They create disposable stores and use fictional recipients.

### Runtime settings and manual backup

Use the built server with a persistent writable filesystem. The static files in `dist` alone cannot run authentication or publishing. Keep the data directory outside any publicly served directory. Run one Node instance per database. Stop the process before copying the entire data directory for a consistent backup. Retain the uploaded images as older revisions can reference them. After initialization, editing `seed.js` or `guestbook.js` does not replace existing staff content.

| Environment variable | Use |
| --- | --- |
| `HOST` | Defaults to `127.0.0.1`. Set the appropriate listening interface for hosting. |
| `PORT` | Defaults to `4173`. |
| `DATA_DIR` | Defaults to `./data` locally. Hosted mode requires an absolute existing path matching `RAILWAY_VOLUME_MOUNT_PATH` when provided. |
| `SECURE_COOKIE=1` | Automatic in hosted mode. Preserve the request Host header through the reverse proxy. |
| `PHOTO_REUSE_CONFIRMED=1` | Enable the bundled campus photos for external guests only after confirming permission for the full selection. |

Serve over HTTPS, preserve the public Host header, and set X-Forwarded-Host at a reverse proxy. Keep staff setup files and database backups private. The default local build uses the official photos for review. External guest requests receive branded placeholders until permission is confirmed. Staff can also replace any photo with approved uploads. Published media metadata, including source and credits, is public. Do not upload confidential files.

## Source and content checks

The style follows the [KolmeKampusta pages](https://github.com/KolmeKampusta/test/tree/main) and the [Camp Calculator](https://kolmekampusta.github.io/test/europe/Camp-Calculator-en.html). The colour wordmark comes from the [Kisakallio campus page](https://github.com/KolmeKampusta/test/blob/main/Kisakallio-kampus-V2.html). Barlow, Barlow Semi Condensed and Inter are served locally. Glass uses Inter for interface text and date ranges, with Barlow Semi Condensed for headings. The [official site](https://www.kolmekampusta.fi/fi) and [facilities directory](https://www.kolmekampusta.fi/fi/meista/tilat) supplied the logo, starter imagery and venue references. See `photos.json` for the individual image sources and `facilities.json` for facility URLs. These references do not establish redistribution rights.

The schematic maps were drawn using the [official maps](https://www.kolmekampusta.fi/fi/meista/aluekartta), specifically [Pajulahti, May 2026](https://www.kolmekampusta.fi/sites/default/files/2026-05/pajulahti_opaskartta_2026_fi-en-a3.pdf) and [Kisakallio, October 2025](https://www.kolmekampusta.fi/sites/default/files/2025-10/kisakallio_kartta_25.pdf). They are simplified illustrations with 53 and 43 interactive places respectively. Paths, buildings and pins are approximate. Use the linked official PDFs for full detail and verify placement on site. No GPS coordinates were inferred from the maps.

Reception details and campus addresses come from the [official directory](https://www.kolmekampusta.fi/fi/meista/yhteystiedot). The [Pajulahti](https://app.digitalguest.com/guestbook/Pajulahti) and [Kisakallio](https://app.digitalguest.com/guestbook/Kisakallio) phone guestbooks informed the layout, guest services, hours and event links on 21 December 2026. For differences in regular dining hours the guestbooks took precedence over the public restaurant pages for [Iso-Kukkanen](https://www.kolmekampusta.fi/fi/meista/tilat/ravintola-iso-kukkanen) and [Sport](https://www.kolmekampusta.fi/fi/meista/tilat/ravintola-sport). Staff should confirm seasonal changes, holiday hours, access information, directions and links before public use. There is no live schedule or booking feed. Kisakallio lists an open guest network. The Pajulahti guide directs guests to reception for passwords.

The arrival guidance uses [Pajulahti’s parking instructions](https://www.kolmekampusta.fi/fi/uutiset/2026-03/paijat-hame-liikkuvaksi-tutkitulla-tiedolla-tilaisuus-193) and the [Ravintola Sport location in Kisakallio](https://www.kolmekampusta.fi/fi/meista/tilat/ravintola-sport). Check local signs and confirm guest parking on site before recommending a particular lot.

### Remaining photo placeholders

The following points use the branded fallback until an exact photo is available. These records are editable under Map points.

- **Pajulahti** — parking areas 1–5, outdoor gym, Pajunpesä, Loue, Paahtimo, grass and artificial pitches, beach football, athletics track, campfire site, canoe launch, playground, outdoor games, gravel pitch, beach field and outdoor trails.
- **Kisakallio** — parking areas 1–8, canoes, fitness trail, Kotamäki, lean-to, games area, tennis, handball hall, Koivupiha, Kampus and Villas Basket, SSO, Kaarina, Katajanoksa, Olotila, Kallio and Koivu.

## Verification

Run `npm run verify` to build and run the test suite. Tests use an isolated temporary database. Install a local Chrome or Chromium browser or use `npx playwright install chromium`. Set `CHROME_PATH` for a nonstandard executable. Set `CAPTURE=1` to save browser screenshots under `tmp/`.

Follow the [visual reference procedure](tests/PRESERVATION.md#visual-reference-procedure) to compare both campuses with the approved version, check the public and interactive builds and capture fictional guest and staff screens locally.

The suite checks touch swipes, guestbook search and links, dated notices, dining overrides, QR decoding, deep links, style and language switching, saved preferences, staff control of the style bar, mobile logo visibility, scroll position, weekly schedule alignment, place details, narrow layout, keyboard access, automated accessibility rules, authorization, upload privacy, draft preview, publishing, campus isolation, revision restoration, editing pins and adding a page with a navigation link. Real-device gesture checks, an assistive technology walkthrough and on-site wayfinding validation remain manual release checks.
