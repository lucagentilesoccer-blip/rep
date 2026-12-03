# Rep: notes for Claude Code

A static PWA with no build step and no framework. It's deployed by GitHub Pages from `main` (root).

- The program lives in `js/plan.js` as plain data. Most tweaks belong there, not in the UI code.
- Never rename an exercise `id` that has been logged. Logs link to ids.
- After changing any file, bump `VERSION` in `sw.js` (and `VERSION` in `js/app.js` for the label) so installed iPhones pick up the update.
- Keep it offline-first: no external scripts, fonts or APIs. The system font is used on purpose.
- Data is in localStorage under `rep.v1` (see `store.js`). If the shape changes, migrate it in `load()`. Never drop the user's sessions.
- No nutrition features: the user tracks food in a different app.
- The user has a left hip labral tear (PT rules: stop on sharp pinching, catching, or groin pain) and a quad injury history. Jumps, Nordics and max sprints stay off until PT clears them.
- Design: clean and minimal, one accent (#ff5a1f), light plus automatic dark mode, big tap targets (44px or more), and inputs at 16px or larger so iOS doesn't zoom.
- To test: run `python3 -m http.server` and open it at 390×844.
