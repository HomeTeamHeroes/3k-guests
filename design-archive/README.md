# Previous guestbook styles

The [source snapshot](guestbook-styles-c321fe7.zip) preserves the three guest designs from commit `c321fe750253265f4f537e9212c54deac70d5322`. It includes the layout components, theme rules, navigation, demo builder, translation and photo metadata, tests and dependency lockfile. The project still holds the shared photographs and logos in `public/`.

![Previous Finnish glass, English white and Swedish green mobile layouts](previous-designs.webp)

The preview shows Pajulahti in Finnish and English, followed by Kisakallio in Swedish.

| Version | Where to look inside the snapshot |
| --- | --- |
| Finnish glass | `src/guestbook.css` and `src/visitor.css` under `[data-design='glass']` and `[data-glass]` |
| English white | `src/guestbook.css` and `src/visitor.css` under `[data-design='paper']` |
| Swedish hybrid and the former green Kisakallio palette | `src/hybrid.css` and `src/swedish.js` |
| Membership cards and dialogs | `src/club.css` and `src/OmaKlubi.jsx` |

The original language mapping is in `src/common.jsx`. The arrival panel, shortcuts, event cards, search and scrolling also depend on `src/Guestbook.jsx` and `src/main.jsx`.

## Run the old comparison

Extract the archive into a separate directory. Copy this project's `public/` directory into it alongside `package.json`. With Node.js 24 or newer, run `npm ci` and `npm run test:demo` there. Serve `dist-demo/` at the `/3k-guests/` URL prefix. Select FI, EN or SV to see the corresponding original theme on either campus.

For the complete historical project including original assets, a separate Git worktree also works.

```sh
git worktree add --detach ../3k-guests-style-reference c321fe750253265f4f537e9212c54deac70d5322
```

The archive and preview stay outside the published GitHub Pages build.
