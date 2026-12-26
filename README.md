# Kolmen kampuksen vierasopas

A Finnish, English and Swedish guest guide for Pajulahti and Kisakallio. The public guide and staff CMS run together as a Node.js application. React provides the screens, Express serves the site and API, and SQLite stores staff access, content and revisions. Use Node.js 24 or newer.

## Try Joulu Pajulahdessa with guests and staff

On your phone, open the Vercel review in [Finnish](https://3k-guests-git-review-jussi-saarinens-projects.vercel.app/demo/?lang=fi) or [English](https://3k-guests-git-review-jussi-saarinens-projects.vercel.app/demo/?lang=en). Sign in to Vercel if prompted. The interactive preview pairs the sample guide with the **Guests and surveys** workspace for Pajulahti. It uses fictional records in this browser only. Test invitations become available in the outbox when you open or refresh the demo after their scheduled time. No email is sent. Reset the samples to start over or bring expired stays up to date.

Run `npm run test:phone` to build and check this preview locally. The read-only guide at the root and GitHub Pages stay separate from the survey demo.

### Coupons and Klubi

In the interactive demo, try **View public coupons**, then **Klubi sign-in → Try as member · Elin**. In the local server demo, use `elin.lind@example.com` and `0842084208420842`. Open the public view again to clear both demo sign-ins. Select Aino Aalto to see a participant coupon, or Leo Kivi for a different offer. The static Vercel sandbox stores all sample rules and tags in the browser so testers can play both roles. Use fictional data only.

On the Node app, open **Guests and surveys → Coupons** for the selected campus. Pick a publication date and time in Helsinki. The coupon appears at the start minute and disappears at the optional end minute. Leaving the end blank keeps it live until paused or removed. Times skipped by the spring clock change are invalid. A repeated autumn time uses its first occurrence. Uncheck **Enable scheduled display** to pause a coupon. Tap an eligible coupon in the guide to see its terms and optional shared code. Displaying an offer does not track redemption or enforce a checkout discount.

| Audience | Who sees it |
| --- | --- |
| Public | Everyone on that campus guide, including signed-out visitors |
| Klubi members | Signed-in members, optionally filtered by membership tags |
| Event participants | Guests signed into a visible programme during their stay, optionally restricted to one event and stay tags |
| Tagged members or participants | A signed-in member or current participant with any selected tag |

Use **Klubi** to add members and edit membership tags. This is an app-managed roster across both campuses, independent of any outside membership service. Give the one-time-displayed personal code privately to its member. Members sign in using email and this code. **Replace code** ends their sessions. Deleting a membership revokes access on both campuses.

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

## Read-only phone demo

[Choose a campus](https://hometeamheroes.github.io/3k-guests/) or open a guestbook in your language.

| Campus | Finnish | English | Swedish |
| --- | --- | --- | --- |
| Pajulahti | [FI](https://hometeamheroes.github.io/3k-guests/pajulahti/?lang=fi) | [EN](https://hometeamheroes.github.io/3k-guests/pajulahti/?lang=en) | [SV](https://hometeamheroes.github.io/3k-guests/pajulahti/?lang=sv) |
| Kisakallio | [FI](https://hometeamheroes.github.io/3k-guests/kisakallio/?lang=fi) | [EN](https://hometeamheroes.github.io/3k-guests/kisakallio/?lang=en) | [SV](https://hometeamheroes.github.io/3k-guests/kisakallio/?lang=sv) |

New guests at Pajulahti and Kisakallio start in Glass in Finnish, English and Swedish. The style banner above the campus picker and both home pages offers Glass and Classic. Select × to hide the banner. The palette beside the language selector then opens a compact Glass / Classic menu. **Change style** at the bottom of either home page or the campus picker opens the same menu. Switching styles keeps the banner hidden and preserves the current scroll position. Guest links use [reviewed destinations](src/guestLinks.js) in the selected language when available. Swedish falls back to English, then Finnish. An EN or FI badge identifies a different destination language. Check the actual page, campus and product before adding a translation. The [demo photo list](scripts/demo-photos.json) records the sources and translated descriptions of the extra images.

The guest language selector includes FI, EN and SV on GitHub Pages, the Node server and draft previews. The [Swedish dictionary](scripts/sv.json) uses the English sample text as keys. The demo build checks for missing translations. The staff app still edits Finnish and English. New copy on the server falls back to English, then Finnish, until a Swedish translation is added to the dictionary.

The public demo uses the repository’s sample content and bundled photos. Times and upcoming cards follow the Helsinki calendar. The Services shortcut replaces the map. The demo has no staff screens, map pages, API, database or uploads. External links, calls and email links still go to their real destinations. This is a design preview. Confirm schedules and photo reuse before using it as a production guest guide.

Run `npm run build:demo` to create `dist-demo/` for the `/3k-guests/` project path. Each guest page has its own directory entry for direct links and refreshes. Run `npm run test:demo` to rebuild and test those pages locally. The [Pages workflow](.github/workflows/pages.yml) publishes only that build after successful checks on `main`. Updates to the staff database stay on the Node server.

### Phone reviews before merging

Bookmark [Pajulahti](https://3k-guests-git-review-jussi-saarinens-projects.vercel.app/pajulahti/?lang=fi) and [Kisakallio](https://3k-guests-git-review-jussi-saarinens-projects.vercel.app/kisakallio/?lang=fi) on your phone. Sign in to Vercel if prompted. Both links open in Finnish. Use the language selector for English and Swedish.

1. Push changes to [review](https://github.com/HomeTeamHeroes/3k-guests/tree/review). Vercel builds the same read-only demo at the site root and updates both bookmarks after a successful deployment.
2. Open a pull request from `review` to `main`. The [Guestbook tests](.github/workflows/review.yml) run on opening and on each update. They cover the app, the Pages demo under `/3k-guests/` and the Vercel demo under `/`. To reproduce locally, run `npm run verify`, then run `npm run test:demo` with `DEMO_BASE_PATH=/`.
3. Check both campuses on a phone. After the tests and review pass, merge the pull request to update GitHub Pages. Keep the `review` branch for the next round and sync it with `main` before starting new work.

### Oma Klubi in the phone demo

Tap **Klubi**, **Club** or **Klubb** in the bottom bar to open Oma Klubi as Elin Lind, a fictional member. The home card and Services directory open the same dashboard. Switching languages keeps the current campus, demo account and coupon state.

| Campus | Finnish | English | Swedish |
| --- | --- | --- | --- |
| Pajulahti | [FI](https://hometeamheroes.github.io/3k-guests/pajulahti/oma-klubi/?lang=fi) | [EN](https://hometeamheroes.github.io/3k-guests/pajulahti/oma-klubi/?lang=en) | [SV](https://hometeamheroes.github.io/3k-guests/pajulahti/oma-klubi/?lang=sv) |
| Kisakallio | [FI](https://hometeamheroes.github.io/3k-guests/kisakallio/oma-klubi/?lang=fi) | [EN](https://hometeamheroes.github.io/3k-guests/kisakallio/oma-klubi/?lang=en) | [SV](https://hometeamheroes.github.io/3k-guests/kisakallio/oma-klubi/?lang=sv) |

Tap the card, purchase total, coupons or booking for details. Each campus has its own sample benefits. After signing out, choose **Kokeile demoa**, **Try the demo** or **Prova demon** to return directly to Elin’s account with your coupon history intact. You can also try the simulated email sign-in. No credentials are collected, no email is sent and the sample coupons have no value. Sign-in and coupon use stay in the current browser tab. **Reset demo** restores the sample benefits for both campuses. The membership link below the demo opens the official Finnish website.

## Start locally

Run these commands in the project directory on a fresh checkout.

```sh
npm ci
npm run build
npm start
```

Open [the campus picker](http://127.0.0.1:4173/), [Pajulahti](http://127.0.0.1:4173/pajulahti), [Kisakallio](http://127.0.0.1:4173/kisakallio) or [staff administration](http://127.0.0.1:4173/admin). For code changes, use `npm run dev` in place of the production server. The development server is intended for local use only.

On first start the server creates `data/guide.sqlite`, `data/uploads/` and a private, one-use code in `data/admin-setup.txt`. Only someone with access to that file can initialize the staff account. Paste the code into **Asennuskoodi / Setup code** at `/admin`, choose a password of at least 12 characters and store the password privately. Setup removes the code file. This version has one staff account and eight-hour sessions. To recover access, stop the server, run `npm run admin`, then restart. This invalidates the old password and all sessions and issues a new setup code. Content is preserved.

## Guestbook

Each campus home page opens with a welcome photo, check-in and checkout, reception, Wi-Fi and dining. Guests can swipe through cards, use the arrows and dots or press the left and right arrow keys on a carousel.

The header search finds services, cards, linked pages and meal times in all three languages. It recognizes everyday terms such as *parkki*, *gym hours* and *medlemsförmåner*. Check-in and checkout results show the same times as the home page for the current Helsinki date. Tap a time to open the stay panel. Wi-Fi searches lead to the campus Wi-Fi page, with the first line of its description as the answer. Put the network name and password instructions together on that line.

Use Back to return to the same search. Switching languages keeps the current reading position and selected card. A search result can open a specific card, such as [public swimming at Pajulahti](http://127.0.0.1:4173/pajulahti#activities/swim). Map links still open the interactive map directly.

The bottom bar has four shortcuts in order — **Home, Getting here, Contact and Club**. Tap Home or the logo to return to the top of the current campus guide in the selected language. The back arrow returns to the previous screen or goes home after direct entry. **Campus website** opens the official campus page from both Services and Contact. Club opens the campus membership section on the Node server and the Oma Klubi dashboard in the static demos.

**Saapuminen / Getting here** and the **Arrival and parking** tile in Services open the same directions, parking and reception information. The banner opens Google Maps with the campus address as the destination. This external link also works in the Pages demo, which still omits the interactive campus maps. Menus, tickets, timetables, surveys and reporting forms open external services. Some linked services are available only in Finnish.

When the activities or events carousel has more than one card, **Näytä kaikki / Show all / Visa alla** opens a list of the same cards. Choose an activity to jump to its card or an event to open its official page. Closing the list without choosing keeps the current card in view.

### Shared guest design

To compare styles on the local Node server, open [Pajulahti](http://127.0.0.1:4173/pajulahti?lang=fi) or [Kisakallio](http://127.0.0.1:4173/kisakallio?lang=fi). The browser remembers the selected style and banner visibility separately across visits, campuses and languages on the same site. Links with `ui=classic` or `ui=glass` override the saved style for that link and subsequent navigation. Choosing a style in the banner or menu updates the saved preference. If browser storage is unavailable, the controls still work during the visit. Staff previews leave guest preferences untouched.

The language selector changes the guest copy and local formatting. Both styles use the shared layout in `src/hybrid.css`. The style banner and Glass rules are in `src/glass.css`. The [design archive](design-archive/README.md) includes the previous Finnish glass design, English white design and the former green Kisakallio theme, with a mobile preview and instructions for reuse.

| Campus | Finnish | English | Swedish |
| --- | --- | --- | --- |
| Pajulahti | [Home](http://127.0.0.1:4173/pajulahti?lang=fi) · [Map](http://127.0.0.1:4173/pajulahti/map?lang=fi) | [Home](http://127.0.0.1:4173/pajulahti?lang=en) · [Map](http://127.0.0.1:4173/pajulahti/map?lang=en) | [Home](http://127.0.0.1:4173/pajulahti?lang=sv) |
| Kisakallio | [Home](http://127.0.0.1:4173/kisakallio?lang=fi) · [Map](http://127.0.0.1:4173/kisakallio/map?lang=fi) | [Home](http://127.0.0.1:4173/kisakallio?lang=en) · [Map](http://127.0.0.1:4173/kisakallio/map?lang=en) | [Home](http://127.0.0.1:4173/kisakallio?lang=sv) |

## Staff workflow

1. Choose Pajulahti, Kisakallio or shared content. Switch the editor language with FI or EN. Guest copy is edited in paired fields. Missing translations are flagged. The guest app falls back to the available language.
2. **Pages and cards** contains pages, nested sections, buttons, notices and schedules. Expand a row to edit it. Use the arrows to reorder. Duplicates start hidden. The home and map routes are permanent. The first page is the campus guestbook. Edit the welcome photo and title there. The page description appears as a closing message under the cards.
3. **Campus and menu** sets the cover image, campus name, city, reception phone and email and bottom navigation. Select the Reception link type for a button that should follow contact changes. **Shared content** controls the common logo and interface labels.
4. **Map points** lets you add a point by clicking the map, move it by dragging, or pick it from the list. New points are hidden until you use the eye control. Verify the location, both languages, photo and links before showing it. Only enter GPS coordinates confirmed independently, in latitude, longitude order. Pin positions are fractions of the artwork width and height. When changing the artwork, preview the alignment of all pins. **Map legend** edits categories used by the map, directory and filters.
5. **Media** accepts JPEG, PNG, WebP and AVIF up to 16 MB. Files are re-encoded as WebP. Focal points and cropping are non-destructive. Replacing an image updates all its references in that campus. Removing or hiding referenced items can remove related links from the guest guide. The editor warns before deletion. Hidden places, sections, pages, menu items and cards are omitted from the public response.
6. **Save draft** keeps changes private. **Preview** saves pending changes and opens a signed-in preview of the saved drafts in phone or desktop size. Switch languages inside the preview to compare the same page or map point. **Publish** updates only the selected campus or the shared labels. Refresh a guest session to see the result. **History** restores a prior publication to the draft. Publish again to make it live. Concurrent edits are checked using a version number.
7. **QR codes** generates a PNG for any published page or map point. Use the final HTTPS origin and test on a guest phone before printing. A loopback link only works on the computer running the app. A direct link such as [Pajulahti Hall in English](http://127.0.0.1:4173/pajulahti/map/hall?lang=en) bypasses campus selection. Campus and language preferences are stored on the device.

### Editing the guestbook

- **Courses and events** is maintained manually for each campus. Link each card to the full event page on the website. Use **Katso tapahtuma / Event details** for the button. The calendar card opens the full event listing. Staff can save an unfinished draft, but visible events need web links before publication. See [Future plans](FUTURE_PLANS.md) for later work.
- **Stay information** supports a background photo, time highlights, information rows and buttons. A reception contact can display the number saved in **Campus and menu**. Keep this section first to include it in the welcome area. Wi-Fi appears with reception in the stay panel.
- **Today** follows Helsinki time. Below the meal preview, the guide features an ongoing event or a current or upcoming timed activity. For activities, use a time range followed by an optional access note, such as “07:00–21:00 · room key required”. When neither is available, the next meal or open café can appear instead. **Show full day** opens the meal schedule, ongoing events, activity times and reception contact. The dining page shows the same meal times with a Monday–Sunday date range, dated exceptions and a link to call reception when available.
- **Notices** are Today rows without hours. Use the AlertCircle icon for amber exceptions and an info icon for turquoise announcements. Put the key change in the title and supporting information in the body.
- **Activity cards** can have one daily value or seven weekday values under **Today and search results**. Use **Date overrides** for closures or holiday hours, just as on meal rows. Enter a short access or booking instruction when no hours are confirmed. An empty weekday skips that activity in Today. Select **Exclude from Today** to remove the schedule.
- **Events** can appear in the carousel before they happen. Set **Event starts (Today)** to the first actual day and **Show through** to the final day. With only a start, Today lists the event on that day alone. Leave the start blank to keep it out of Today.

The sample activity schedule uses the published [Pajulahti pool](https://www.kolmekampusta.fi/fi/meista/tilat/pajulahden-uimahalli), [Pajulahti saunas](https://www.kolmekampusta.fi/fi/meista/tilat/pajulahden-rantasaunat), [Kisakallio sauna](https://www.kolmekampusta.fi/fi/meista/tilat/kisakallion-rantasauna) and [equipment rental](https://www.kolmekampusta.fi/fi/vapaa-aika/aktiviteetit/valine-ja-kenttavuokraus) information. The demo has no live availability feed. Check seasonal and holiday changes before publishing.
- **Swipe cards** groups related information such as room amenities or activities. When any currently visible card has a photo, **Automatic** fills the remaining cards using a linked destination, a matching campus photo, the section or campus cover, or the first available photo in the slider. Choose a specific photo to override it. The original card records stay unchanged. Slides without any photos in the group remain text-only. **Feature cards** shows every card in the section at once. Set the icon, photo, bilingual title and text, link and button label for each card. To make a section searchable, add a card under **Services** and choose **Home section** as its link type.
- Use **Show from** and **Show through** to limit the dates of a stay card, notice, event or offer. Both dates are inclusive and use Helsinki time. The display filters apply to published cards already sent to the browser. Keep confidential or unreleased material in a draft.
- The local upgrade replaces only untouched starter documents at version 1 and retains the previous version in **History**. Existing edited campuses keep their content and can add the new sections using **Pages and cards**.

## Participants and guest surveys

On the Node server, choose a campus at [/admin](http://127.0.0.1:4173/admin) and open **Osallistujat ja kyselyt / Guests and surveys**. This workspace saves separately from guide drafts and publication history. The Vercel demo has no access to the server's data. When a participant opens the guide, the front-page hero shows the programme name and the photo of a matching event, falling back to the campus cover.

1. In **Guests**, download the CSV header or paste a table with headers. Choose **Check list** and review the number of new and duplicate stays before importing. The following fictional row illustrates the format.

   ```csv
   name,email,checkIn,checkOut,eventCode
   Aino Esimerkki,aino@example.com,2026-12-23,2026-12-26,JOULU26
   ```

   The importer accepts UTF-8 comma, semicolon or tab separated files with up to 5,000 stays per import. Finnish headers such as `nimi,sähköposti,saapuminen,lähtö,tapahtumakoodi` and dates such as `23.12.2026` work too. A blank or omitted event code works for survey-only stays. Invalid rows block the whole import. The same campus, normalized email, dates and event code count as one stay. Importing again skips matching stays. Remove incorrect stays before importing corrections.
2. In **Programmes**, select an imported code or enter one, such as `JOULU26`. Name the event **Joulu Pajulahdessa** and enter the participant instructions in Finnish or English, with optional translations and an HTTPS link. Use a distinct code per event. Saving a visible programme makes it available immediately. Public event cards are edited separately.
3. Use **Guests → Show code** to give the individual guest their private code at reception. On the campus home page, open **Oma kurssi tai leiri / My course or camp** and enter the listed email and personal code. The event code groups guests and does not grant access. Access requires a visible programme and a current stay, including arrival and departure days in Helsinki. The session lasts up to 24 hours. Guests can sign out on shared devices.
4. In **New invitation**, select the event, optional check-out range and message language. Review the subject and body. The system fills the guest and event fields and appends a private survey link. Choose a fixed day or 0–90 days after each check-out, and a Helsinki time. **Preview invitation** shows the audience size, skipped stays, overdue count and one personalized sample. Confirm to queue that snapshot. Later imports need a new campaign. A stay can receive one uncancelled invitation per mode.
5. **Local test** is the default. It sends no email. To try the whole flow with fictional data, choose a past fixed date and **Schedule test**, then **Outbox → Open invitation**. Use **Refresh** to see a queued invitation become ready. Each link accepts one response within 30 days. Cancelling a campaign cancels pending and failed invitations and revokes unanswered local links. It cannot recall sent email.
6. **Results** separates local tests from email campaigns. Filter by campaign, event or check-out dates. The response rate uses released test links or SMTP-accepted messages. Overall satisfaction counts ratings of 4 or 5. Skipped category ratings are excluded. NPS uses the percentage scoring 9–10 minus the percentage scoring 0–6. Daily counts use Helsinki dates. The CSV export includes filtered answers and free text, without names, email addresses or tokens.

Responses are linked to invitations. Keep the database, backups, access codes and exports private. Removing a stay deletes its name, email and personal code, ends access and cancels pending invitations. Existing answers, event code and departure date remain for reporting. Review free text for identifying details and set a retention policy before using real lists.

### Optional mail delivery

There is no Brevo integration. The Node process checks due items at startup and every 30 seconds, including overdue items after downtime. Keep one server running with persistent storage. With no SMTP configuration, only the local outbox is available. Local campaigns remain local even if SMTP is enabled later.

To enable real delivery through your own SMTP relay, set `SURVEY_SMTP_HOST`, `SURVEY_FROM` (sender email), and `SURVEY_ORIGIN` (the public HTTPS origin of the Node app without a trailing slash). Set `SURVEY_SMTP_USER` and `SURVEY_SMTP_PASS` if required. Port 465 uses TLS by default. Set `SURVEY_SMTP_PORT` for another port with STARTTLS. Restart the server and explicitly choose **Email (SMTP)** for a new campaign. Only import recipients intended for the survey. Check the preview and immediate count before confirming. Failed or interrupted sends require a manual retry after checking relay acceptance. SMTP acceptance does not confirm inbox delivery.

## Hosting and backups

Use the built server with a persistent writable filesystem. The static files in `dist` alone cannot run authentication or publishing. Keep the data directory outside any publicly served directory. Run one Node instance per database. Stop the process before copying the entire data directory for a consistent backup. Retain the uploaded images as older revisions can reference them. After initialization, editing `seed.js` or `guestbook.js` does not replace existing staff content.

| Environment variable | Use |
| --- | --- |
| `HOST` | Defaults to `127.0.0.1`. Set the appropriate listening interface for hosting. |
| `PORT` | Defaults to `4173`. |
| `DATA_DIR` | Defaults to `./data`. Mount a persistent private directory here when hosting. |
| `SECURE_COOKIE=1` | Set behind HTTPS. Preserve the request Host header through the reverse proxy. |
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

The suite checks touch swipes, guestbook search and links, dated notices, dining overrides, QR decoding, deep links, style and language switching, saved preferences, banner dismissal, the palette menu, scroll position, weekly schedule alignment, place details, narrow layout, keyboard access, automated accessibility rules, authorization, upload privacy, draft preview, publishing, campus isolation, revision restoration, editing pins and adding a page with a navigation link. Real-device gesture checks, an assistive technology walkthrough and on-site wayfinding validation remain manual release checks.
