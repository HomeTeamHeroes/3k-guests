# Build a mobile-first guest guide for Kolmen kampuksen urheiluopisto

Build a working bilingual web app for guests at **Pajulahti in Lahti** and **Kisakallio in Lohja**. A guest arriving with luggage should be able to find reception, check meal times or call for help with one hand. Open instantly from a link or QR code, without an account or installation. Deliver the guest app and a working staff CMS in the same project.

## Design direction

Use [DigitalGuest’s guest directory](https://digitalguest.com/digital-guest-directory/) for inspiration on organizing a stay. Take the visual identity from the [KolmeKampusta repository](https://github.com/KolmeKampusta/test/tree/main). Inspect [Kisakallio-kampus-V2.html](https://github.com/KolmeKampusta/test/blob/main/Kisakallio-kampus-V2.html) for photography and layout, [Tilat-V2.html](https://github.com/KolmeKampusta/test/blob/main/Tilat-V2.html) for search, filters and detail views, and the [Camp Calculator](https://kolmekampusta.github.io/test/europe/Camp-Calculator-en.html) for mobile styling. If the live sample is unavailable, inspect its [HTML and CSS](https://github.com/KolmeKampusta/test/blob/main/europe/Camp-Calculator-en.html).

- Use **Barlow Semi Condensed 700** for headings and **Barlow 400–700** for body text and controls. Start with 33 px hero titles, 28 px section headings and 16 px body text.
- Use navy `#1F2C56` for headings and primary actions, blue `#3E5E9D` for links, slate `#465677` for supporting text, mist `#EFF4FB` for secondary surfaces, white backgrounds and `#DCE3EE` dividers.
- Pair authentic photography with a subtle navy gradient, the official white logo and a short welcome. Use 16–24 px gutters, rounded corners, simple outline icons and 52 px high pill-shaped primary buttons. Reserve the strongest visual emphasis for the next useful action.
- Fill the phone viewport naturally. Respect safe areas and use touch targets of at least 44 × 44 px. On desktop, expand into a comfortable two-column layout with the map and directory side by side.

## Guest experience

1. On a first visit, offer two large campus photos under **Valitse kampus / Choose your campus**. Campus-specific links skip this step. Remember the choice and keep a campus switcher visible. Switch all content, contacts, images and maps together.
2. On the home screen, show **Tervetuloa Pajulahteen** or **Tervetuloa Kisakallioon**. Keep **Avaa kartta**, **Ruokailu** and **Soita vastaanottoon** visible without scrolling on a typical phone. Follow with **Tänään** for current notices and meal times, then photo cards for arrival, parking, accommodation, Wi-Fi, sports facilities, saunas and activities.
3. Use a persistent bottom bar with **Etusivu / Home**, **Kartta / Map**, **Palvelut / Services** and **Apua / Help**. Give each service a clear action such as **Näytä kartalla / Show on map** that opens the matching place directly.
4. Default to Finnish throughout. Keep a clearly labeled **FI / EN** selector accessible even in a place detail view. Provide natural English for every screen, map label, legend, filter, modal, button, error and image description. Preserve campus, page, map position, filters and selected place when switching. Remember the language. Keep Finnish place names visible alongside translations when useful for matching physical signs.

## Interactive maps

Start with the [official campus maps](https://www.kolmekampusta.fi/fi/meista/aluekartta). Check for newer versions of the [Pajulahti map](https://www.kolmekampusta.fi/sites/default/files/2025-08/pajulahti_opaskartta_2025_kokoontumispaikat-uusi.pdf) and [Kisakallio map](https://www.kolmekampusta.fi/sites/default/files/2025-10/kisakallio_kartta_25.pdf). Match verified building positions, paths, entrances and printed marker numbers where available.

- Create a zoomable, pannable map for each campus with reset, search, category filters, a collapsible legend and an accessible list view. Use icons and text alongside color. Keep labels and legend entries in editable translation fields, separate from the artwork.
- Use one place record for its pin, list entry, service links and detail view. Selecting any of these should highlight the same location and open a mobile bottom sheet or desktop detail panel. Include a photo, name, description, opening hours, accessibility details, directions and relevant links where verified. Closing it restores the prior map view.
- Support direct links to individual places. Use verified coordinates for external navigation. Never infer GPS coordinates from artwork. Keep unverified locations in draft and provide the official map link if a map is unavailable.

## Staff admin at `/admin`

Provide authenticated, server-protected editing with persistent database and media storage. Staff must be able to update every guest-facing item without code or redeployment.

- **Pages and cards** — Create, edit, duplicate, reorder, hide, publish and delete pages, sections, cards and menus. Edit every text string, icon, photo, button, destination, contact, opening time, notice and modal. Support internal pages, map points, external URLs, phone and email links.
- **Map editor** — Select a campus, upload or replace map artwork, click to add a point and drag to reposition it. Save positions relative to the map so pins stay aligned at every screen size. Edit numbers, names, categories, icons, colors, legend text and order, visibility, coordinates, modal photos, modal copy and actions. Preview pin alignment before publishing replacement artwork.
- **Languages and publishing** — Show Finnish and English fields side by side. Flag missing translations. Preview both languages on mobile and desktop, save drafts, publish and restore prior versions. Keep campus-specific content separate and identify shared content clearly.
- **Media library** — Upload, replace, crop and reuse images. Edit focal points, captions, bilingual alt text, sources and credits. Warn before removing media or places referenced elsewhere.

## Photography, content and verification

Prefer authentic images from [Kolmen kampuksen urheiluopisto](https://www.kolmekampusta.fi/fi). If needed, use Google Images to locate original Pajulahti or Kisakallio photos. Verify the campus, subject and reuse permission. Use a replaceable branded placeholder when a suitable photo cannot be confirmed. Optimize images for mobile. Never invent opening hours, phone numbers, accessibility claims or directions.

Deliver a runnable implementation with bilingual starter content for both campuses, setup instructions, a secure first-admin setup and a list of any remaining placeholders. Test keyboard navigation, screen reader labels, contrast, long Finnish words and layouts from 320 px to desktop.

**Prove the full workflow.** Open Pajulahti from a QR link, search for Pajulahti-halli, open its details and switch to English without losing the selection. In admin, change the photo, English description and legend entry. Confirm drafts stay private. Publish and verify the changes in a separate guest session. Confirm Kisakallio is unchanged and anonymous users cannot edit content. Report what passed and what remains unverified.
