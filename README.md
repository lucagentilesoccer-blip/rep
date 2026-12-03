# Rep

A personal training app: readiness score, set logging with plate math and warm-ups, rest timer, soreness check-in, muscle recovery map, training load, weekly recap, and Gaffer, the built-in coach. Installable on iPhone, works offline, and keeps all data on the phone.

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
| `js/body.js` | Apple Health data, readiness score, muscle recovery map, training load, plate math, warm-ups, weekly recap |
| `js/logic.js` | Cycle phase, auto-adjusted workouts (ramp, deload, restart, soreness), coach insights, Ask Claude prompt |
| `js/app.js` | Screens and taps |
| `js/store.js` | Saving to the phone (localStorage) |
| `js/chart.js` | Line charts |
| `css/app.css` | Look and feel (colors at the top) |
| `sw.js` | Offline cache. Bump `VERSION` on every change. |

No build step: plain HTML, CSS and JavaScript modules. To preview locally, run `python -m http.server` in this folder and open http://localhost:8000.

## Data
Everything is saved on your phone. Use Settings → Export backup now and then. Import it on a new phone or after clearing Safari.

## Apple Health
Web apps can't read Apple Health directly. Rep pulls Health data as JSON from a sync address (Settings → Apple Health sync). The plan is for a Mac mini to receive the Watch data and serve it there. The format is `[{ "date": "2026-12-03", "sleep": 452, "hrv": 71, "rhr": 52, "protein": 140, "kcal": 2600 }]` (sleep in minutes or hours). Until that's running, enter the numbers by hand.
