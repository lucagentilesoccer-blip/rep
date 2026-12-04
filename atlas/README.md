# Atlas worker

Answers the Atlas chat in Rep using the Claude app (Claude Code) on your own computer, on your Claude plan.

- Rep posts messages to Supabase (`atlas_send`). This worker polls `atlas_work` every 3 seconds with its own
  worker token (only its SHA-256 is stored in the database), runs `claude -p`, and writes replies with `atlas_reply`.
- Each morning after 6:30 it writes insights for Today, Body and Progress (`atlas_note`, topics `today`, `body`,
  `progress`); on Sunday after 7 PM a weekly check-in (topic `week`).
- `config.json` (not in git): `{ "token": "...", "claude": "C:\\...\\claude.cmd" }`. Logs go to `worker.log`.

On Windows it runs at sign-in through a Task Scheduler task called "Rep Atlas" that starts `run.vbs` (hidden window).
