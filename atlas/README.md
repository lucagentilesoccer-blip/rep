# Atlas worker

Answers the Atlas chat in Rep using the Claude app (Claude Code) on your own computer, on your Claude plan.

- Rep posts messages to Supabase (`atlas_send`). This worker polls `atlas_work` every 3 seconds with its own
  worker token (only its SHA-256 is stored in the database), runs `claude -p`, and writes replies with `atlas_reply`.
- Each morning after 6:30 it writes insights for Today, Body and Progress (`atlas_note`, topics `today`, `body`,
  `progress`); on Sunday after 7 PM a weekly check-in (topic `week`).
- `config.json` (not in git): `{ "token": "...", "claude": "C:\\...\\claude.cmd" }`. Logs go to `worker.log`.

On Windows it runs at sign-in through a Task Scheduler task called "Rep Atlas" that starts `run.vbs` (hidden window).

## What Atlas learns
- Rep sends a learned summary of your whole history with every sync (`learn`, made by `js/learn.js`): each lift's profile, which health numbers move your lifting, bodyweight, food, sleep, habits, and how Atlas's applied changes turned out.
- The worker keeps a notebook next to it, `notebook.json` (on this computer only): what it believes about you with the evidence, what you told it to remember, and predictions for the week that it grades the next Sunday. Delete the file to start fresh.
- It also keeps a one-line note of each past chat, and anything it said it would check on (like how your hip feels after a game), and asks about it on that day.
- After each workout syncs it writes a short debrief and says whether its own cues were right.
- A copy of the notebook goes to the Atlas tab under "What I remember", where you can see why Atlas believes each thing and forget anything that's wrong. `state.json` keeps what Atlas said in the last two weeks so it doesn't repeat itself.
- Atlas still never changes anything on its own. Every change is a button you tap Apply on.

## Updating the worker
Copy `atlas/worker.mjs` from the repo over `%USERPROFILE%\RepAtlas\worker.mjs`, then restart the "Rep Atlas" task in Task Scheduler (or sign out and back in). `config.json` and `state.json` stay as they are.

