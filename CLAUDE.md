# Rep: notes for Claude Code

A personal strength-training PWA: plain HTML, CSS and ES modules, with no build step and no framework. It deploys through GitHub Pages from `main` (root). **This repo is public.**

## Where things live
- `js/plan.js` holds the whole program as data. Most tweaks belong here, not in the UI.
- `js/logic.js`: cycle phases, auto-adjusted workouts, coach insights (Atlas), the Ask Claude prompt
- `js/body.js`: Health data, readiness (Recovery), the scores (`sleepScore`, `strain`, `energy`, `scoreHistory`), muscle recovery, training load, plate math, warm-ups, weekly recap
- `js/sleep.js`: `parseSleep` turns the Shortcut's raw sleep samples (`stage;start;end` lines) into one night: onset, wake, stages, wake-ups, a compact hypnogram (`h.sl`). sync.js runs it on pull; the raw text isn't stored on the phone.
- `js/app.js`: every screen and interaction (including the workout's tap-a-number dial, set tokens, rest-timer Atlas notes and reminder settings)
- `widget/rep-widget.js`: the Scriptable Home Screen and Lock Screen widget. It calls the `rep_widget` RPC and reads `data.widget`, a summary that app.js hands to sync.js (`setWidgetSource`). The copy in the repo has an empty `KEY`; the app fills it in only on the clipboard (Settings → Widgets). One script, four widgets picked by the widget Parameter (blank, `ready`, `week`, `strength`). Taps run the user's "Open Rep" shortcut (`shortcuts://run-shortcut`), which opens `webapp://lucagentilesoccer-blip.github.io/rep/`; iOS ignores the path, so it always lands on Today.
- `atlas/worker.mjs`: the Atlas chat brain. Runs on Luca's Windows PC (Task Scheduler "Rep Atlas", `%USERPROFILE%\RepAtlas`), polls `atlas_work` with its own worker token, answers with `claude -p` on his Claude plan, and writes daily insights (`coach_notes.topic` today/body/progress, plus `lift`: a JSON map of exercise name → cue shown under each exercise) and a Sunday check-in (`week`). Replies open with a short answer; `## Title` sections with `- Label: value` lines render as cards with stat rows (`fmtMsg`). Replies can carry actions (`tweak`, `log`) that the app applies only when he taps Apply; tweaks live in `tweaks[date]` and `buildWorkout` applies them.
- Watch data: the "Rep Health" Shortcut posts to `health_upsert`. Core numbers go to `health_daily` columns; everything else (sleep_samples, exmin, hravg, hrmax, apple_sleep) merges into `health_daily.extra`, returned by `rep_pull` as `x`.
- About me lives in the private `profile` table (not in git); `rep_pull` returns it and `profile_set` saves it.
- `js/sync.js`: Supabase sync through RPCs that check the private sync key. Push reminders come from the `reminders` edge function, run every 15 minutes by pg_cron; `sw.js` shows them · `js/store.js`: localStorage (`rep.v1`) · `js/photos.js`: progress photos in IndexedDB (on the device only)

## Rules
- Never rename an exercise `id` that has been logged. History links to ids.
- After changing any file, bump `VERSION` in `sw.js` and in `js/app.js` so installed iPhones pick up the update.
- Keep it offline-first: no external scripts or CDNs. The font (Mona Sans) is bundled in `fonts/`.
- If the data shape changes, migrate it in `store.js` `load()`. Never drop the user's sessions.
- Personal and health details live only in the in-app "About me" setting, never in the repo.
- Progress photos never leave the device.
- It's a workout app, not a sport-specific app. Keep the copy and design general.
- The coach is **Atlas**: a calm mentor who briefly explains the why.

## Design system: "Glass over iron"
- Glass for what you touch, open type for what you read. Only controls are glass (`.glass`, `.glass.pill`): tab bar, buttons, pills, segmented switches, sheets, rest timer. Content (lists, the Today headline, workout exercises) sits straight on `.aura` and is held together by spacing and type. **No hairline dividers** (Luca asked for them gone): tappable rows in `.list` get a faint tray and 6px gaps; static rows just get air.
- `.aura` is a moving colour field whose colours and speed come from today's readiness (`setField` in app.js). The background is data, not decoration.
- Today leads with the workout as a stamped headline (`.hero .mast`). In a workout, the current exercise gets a chalk left rule; finished ones fold.
- Colours: slate `#0b1020`, chalk `#f5f3ee` (text and the primary `.btn.chalk`), fog `#9aa3b5`, fresh `#3ddbb4`, steady `#f2b544`, drained `#f2556b`.
- Type: Mona Sans. Numbers use `.plate` (font-stretch 125%, weight 800), like the numbers stamped on weight plates.
- Gestures (bottom of app.js): slide along the tab bar to scrub tabs, swipe between tabs, swipe from the left edge to go back, drag sheets and the rest timer down to close, hold + or − to repeat. Hold-to-repeat must survive re-renders: `keepHeld` puts the pressed button back after `render`/`reSheet`, otherwise iOS sends the release to a detached node and it never stops. Page changes animate `#app` only (`in-l`, `in-r`, `in-up`), never the tab bar. Don't bring back View Transitions on the root: they made the tab bar flash.
- The tab bar centres without transforms (iOS repaint flicker) and only animates transform and opacity. Its sliding pill is `.ind`, positioned by `--i`.
- Background refreshes (sync, Watch data, returning to the app) go through `softRefresh()`: it only re-renders when the data actually changed, and renders `still` (no count-ups, growing bars or chart traces). Never call a plain `render()` after a sync; that looked like the app reloading.
- Today is a timeline (`dayNodes`/`timelineHTML`): morning routine, the lift (headline via `mastHTML`, lifts with today's weights), calendar practices and games, before bed. The next thing to do gets the glowing dot. Other workouts live in a sheet. Tapping a day in the week strip shows that day's timeline (`daySheet`). Atlas's note sits right under the week strip; under the vitals, `forecastHTML` shows what the Watch numbers predict (today's strength vs usual, tomorrow's readiness with usual vs target sleep); the lifts list shows +N where the weight went up; vitals show HRV and sleep against your own normal (`hrvVs`, `sleepVs`).
- Workout screen: as few buttons as possible. One exercise at a time (`focusIndex`/`focusGroup`; supersets show both): name with a ••• menu (`exMore`: add/remove set, plates, swap, how-to, skip), then weight × reps as huge plate numbers for the set you're on. Tap either to open the dial (`dialSheet`: −/+ through loadable weights via `L.stepW`, quick picks). Plates as slabs, one Atlas line (last time + `why` + `liftCue`), warm-ups, then set tokens (`.tok`; tap a logged one to edit, undo, rate or delete). `#logdock` logs the next set in one tap (`logSet`), toasts the change vs last time (`setDelta`), and the rest timer shows Atlas's next-set note (`restNote`, with a one-tap "Use 140") and effort chips. A finished exercise folds away (`.leaving`) and the next rises (`.arrive`). Use `wRender()` to redraw the workout in place.
- Forecasts (logic.js `readinessEffect`/`strengthToday`/`predictReps`, body.js `tomorrow`): Rep learns how much readiness moves his strength from past lift days (needs 6, uses a 0.16%-per-point prior until then). Predicted reps default the reps number in the workout and show in Atlas's line and the rest note. The forecast also goes to Atlas in the widget summary (`forecast`).
- Plates: `plateMath` uses only plates you own, with optional pair counts (`settings.plateCounts`, typed like 45×2). The plates sheet steps through loadable totals only (`loadableTotals`) and draws one side of the bar to scale.
- Health tab (view key still `body`): three rings (Sleep, Recovery big in the middle, Strain with its target band), the Energy bank line through the day, one read sentence, then Muscles. Each score has a page at `#score/<sleep|recovery|strain|energy>`. Sleep is Apple's Sleep Score rebuilt (duration 50, bedtime vs previous 13 nights 30, wake-ups 20); typing Apple's number for a night overrides that night and calibrates the rest (median gap). Ring colours: sleep `--dusk`, strain `--ember`, recovery by band, energy chalk. Today shows the four as mini rings up top.
- HRV in Recovery uses a 3-day average vs the 3-week normal (Apple's spot readings are noisy), weight 0.2.
- Timer (`#rest`): a card with a big ring, Rest/Hold tag, full label, −15/Skip/+15, last 3 seconds pulse; the grip toggles `.mini`.
- Routines: "Start guided" walks one exercise at a time (`rf` state): sets × sides as dots, timed holds count in 3-2-1, hold, then roll on; finish screen with streak.
- Atlas tab: Today's read is a headline sentence plus a quiet rest (`leadSplit`) and the four scores as chips. Noticing cards lead with a number (`stat`): Atlas's own `cards` note, then `scoreInsights()`, then `L.insights`. Big breathing orb (faster while thinking), "Today's read" headline, swipeable Noticing cards (weekly check-in, Atlas notes, `L.insights`; tap for the full text), then the chat with day dividers and contextual suggestions (`suggestions()`). New chat hides older messages locally (`atlasCleared`). The composer lives in `#dock` outside `#app` so it doesn't move with page slides.
- Launch sequence (CSS under "launch: slow down"): aura blooms, week settles, headline words stamp up, lifts follow, then the rest and the tab bar docks, about 1.6 s. `softRefresh` waits until it's done.
- Tab bar scrub runs on requestAnimationFrame in the bar's own unscaled space: the pill follows 1:1, stretches with speed, rubber-bands at the ends and springs into place on release.
- Settings rows use tinted icon tiles (`ico(name, tone)`), one tone per group.
- Motion: one entrance on launch. Everything else responds to what the user does (set tick, folding, PR sheen, sheets, rest ring). Respect `prefers-reduced-motion`.
- No all-caps labels and no middle-dot meta strings. Use sentence case, tap targets of 44px or more, and inputs of 16px or more.

## Testing
Run `python3 -m http.server`, open the app at 390×844, and click through Today → check-in → workout → finish, plus Body, Progress and Atlas.
