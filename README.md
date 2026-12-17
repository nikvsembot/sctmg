# My models

A phone app for keeping track of tabletop miniatures: what is built, painted, in which pose, and what is on the way.

- One web page, no build step: `index.html`, `app.css`, `app.mjs` (screens), `boot.mjs` (sign-in, saving, pictures), `cut.mjs` (takes models off their white background on the phone).
- Installable: `manifest.webmanifest` and `sw.js` (network first, works offline).
- Saving: Firebase, Google sign-in, each person in their own folder (`users/{uid}/sctmg_*`).
- `art/`: materials and frames made for this app.
- Pictures and the collection are **not** in this repository. They are private and live in the owner's own folder; they are loaded once from a collection file.
- `data/news.json`: release news shown in the app.

Unofficial, for personal use. Not affiliated with Archon Studio or Blizzard Entertainment.
