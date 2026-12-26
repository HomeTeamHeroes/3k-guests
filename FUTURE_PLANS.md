# Guest guide plans

## Current focus

Prioritise the guest experience outside the map. Keep both campuses’ event cards up to date manually and link guests to the full event page, where they can find details, registration and any programme downloads.

## Home Screen installation and notifications

These are planned features for both campuses. The guide will remain usable without installation, an account or notification permission.

1. **Home Screen installation (C1).** Add a web app manifest, branded icons and a standalone launch experience. Open the selected campus in the guest’s preferred language. Offer a dismissible invitation after the guest has explored the guide and keep an installation option in Services. Show the browser install prompt when supported on Android and illustrated Share → Add to Home Screen instructions on iPhone. Hide the invitation when running as an installed app. Test on the review deployment and agree on the permanent HTTPS address before promoting installation to guests.
2. **Updates and offline essentials (C2).** Check for new content when the guide opens or returns to the foreground. Apply app updates without interrupting an active task. Offer a refresh when needed. Cache essentials such as directions and reception details. Show the last successful refresh and clearly mark offline data. Keep time-sensitive schedules, availability and personal tickets out of stale caches. Test updates from an older installed version on iPhone and Android.
3. **Campus notifications (D2).** After production hosting and staff publishing are in place, add a service worker, Web Push subscriptions and a server-side sender. Let staff preview and approve a notice for a specific campus, language and topic, with an expiry and a link to the affected service. Keep important notices in the guide as well, since delivery can be delayed or blocked.
4. **Guest choices.** Ask for permission only after a guest explicitly chooses alerts. Explain the Home Screen requirement for iPhone (iOS 16.4 or newer). Allow supported Android browsers to subscribe without installation. Offer stay alerts for schedule changes and closures with a guest-selected end date. Keep meal reminders, activities, Klubi benefits and marketing separately opt-in. Provide easy unsubscribe, expire stay subscriptions and remove invalid subscriptions. Defer personal alerts until live Klubi accounts are available.

Before launch, test FI, EN and SV on real phones with the guide open, backgrounded and closed. Check locked screens, denied and revoked permissions, lost connections, expiry, campus isolation and the destination opened by each notification.

## Later phases

- **Dining hours from the menu app.** Connect Pajulahti and Kisakallio to our menu app for regular hours and dated exceptions. Use the same campus schedule for Today, weekly dining hours and search in Finnish, English and Swedish. Agree on a fallback for missing or stale data before switching over. Keep the existing schedules in place until then.
- **Personal one-use tickets in Oma Klubi.** A member presents their ticket at the cashier. After the cashier confirms redemption, the ticket is visibly “ripped” and marked as used. Record redemption once on the server so the same ticket cannot be reused on another device or after a refresh.
- **Event updates.** Automate updates from the official event listings for Pajulahti and Kisakallio. Match each event to its campus and detail page. Keep dates, images and Finnish and English descriptions current. Plan how to handle rescheduled or cancelled events, missing translations and staff edits before enabling publication.
- **Maps.** Defer changes to map artwork, pins, clusters, filters and location sheets. Keep the existing maps available while the rest of the guide develops.
