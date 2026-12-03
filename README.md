# Rep

A personal training app: today's plan, set logging, rest timer, soreness check-in, progress charts and a coach. Installable on iPhone, works offline, and keeps all data on the phone.

**Live:** https://lucagentilesoccer-blip.github.io/rep/

## Install on iPhone
1. Open the link above in **Safari**.
2. Tap **Share**, then **Add to Home Screen**.
3. Open Rep from your Home Screen. It runs full screen and works offline.

## Change the plan
- **Quick:** in the app, go to Settings → Edit plan. It saves on that phone only.
- **For good:** edit `js/plan.js` (sets, reps, rest, exercises, the week, coach thresholds), then bump `VERSION` in `sw.js` and push. GitHub Pages redeploys in about a minute.
- Keep each exercise's `id` the same, or its history won't link up.

## Files
| File | What it does |
|---|---|
| `js/plan.js` | The whole program as data. Start here. |
| `js/logic.js` | Cycle phase, auto-adjusted workouts (ramp, deload, restart, soreness), coach insights, Ask Claude prompt |
| `js/app.js` | Screens and taps |
| `js/store.js` | Saving to the phone (localStorage) |
| `js/chart.js` | Line charts |
| `css/app.css` | Look and feel (colors at the top) |
| `sw.js` | Offline cache. Bump `VERSION` on every change. |

No build step: plain HTML, CSS and JavaScript modules. To preview locally, run `python -m http.server` in this folder and open http://localhost:8000.

## Data
Everything is saved on your phone. Use Settings → Export backup now and then. Import it on a new phone or after clearing Safari.
