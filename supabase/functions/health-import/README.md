Deployed edge function `health-import` (verify_jwt off; auth is the sync key in `x-rep-key`, checked by `health_upsert`).
Receives Health Auto Export REST API JSON (`data.metrics[]`) and maps it to `health_upsert` rows:
HRV (avg per day), resting HR, active energy, exercise time, heart rate (avg, max), steps, dietary energy, protein,
sleep (raw samples → `sleep_samples` text filed under the morning the night ended; summarised → `sleep_agg`).
The source lives in the Supabase project; redeploy from there or with the Supabase MCP.
