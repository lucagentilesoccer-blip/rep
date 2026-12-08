// Atlas worker: answers your Rep chat with the Claude app on your own computer, using your Claude plan.
//
// How it works: Rep posts your message to your Supabase database. This script checks every few seconds,
// builds a short brief from your training data, asks `claude -p`, and writes Atlas's reply back.
// It also writes a few insights each morning and a weekly check-in on Sunday evening.
//
// Setup is done for you (see atlas/README.md). Config lives next to this file in config.json:
//   { "token": "<worker token>", "claude": "<path to claude>" }
// The token is a separate secret just for this worker. Your sync key never leaves your phone.

import { readFileSync, writeFileSync, appendFileSync, existsSync, statSync, renameSync } from "node:fs";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const CFG = JSON.parse(readFileSync(join(HERE, "config.json"), "utf8"));
const API = "https://yifgdxcmcaiqnojtqzft.supabase.co/rest/v1/rpc/";
const APIKEY = "sb_publishable_SAcDe3rORrvObMdXpgpFnA_rxwhNtkz";
const SITE = "https://lucagentilesoccer-blip.github.io/rep/";
const STATE = join(HERE, "state.json"), LOG = join(HERE, "worker.log");

const log = (...a) => {
  try { if (existsSync(LOG) && statSync(LOG).size > 512e3) renameSync(LOG, LOG + ".old"); } catch {}
  appendFileSync(LOG, `${new Date().toISOString()} ${a.join(" ")}\n`);
};
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
const saveState = () => writeFileSync(STATE, JSON.stringify(state, null, 2));

async function rpc(fn, args) {
  const r = await fetch(API + fn, { method: "POST", headers: { apikey: APIKEY, "Content-Type": "application/json" }, body: JSON.stringify(args) });
  const t = await r.text();
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}

// the default program, straight from the live app, for when you haven't customized it
let defaultPlan = null;
async function planOf(data) {
  if (data?.planOverride) return data.planOverride;
  if (!defaultPlan) {
    try { const src = await (await fetch(SITE + "js/plan.js")).text(); defaultPlan = (await import("data:text/javascript," + encodeURIComponent(src))).PLAN; }
    catch (e) { log("plan fetch failed", e.message); }
  }
  return defaultPlan;
}

// ── the brief Atlas reads before answering ──
const pad = (n) => String(n).padStart(2, "0");
const isoLocal = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysAgo = (n) => isoLocal(new Date(Date.now() - n * 864e5));
const hm = (m) => (m ? `${Math.floor(m / 60)}h${pad(Math.round(m % 60))}` : "?");

async function brief(w) {
  const D = w.data || {}, P = await planOf(D), wid = D.widget || {}, today = isoLocal();
  const sessions = (D.sessions || []).filter((s) => s.date >= daysAgo(28)).slice(-14).map((s) =>
    `${s.date} ${s.title}: ` + (s.ex || []).filter((e) => e.sets?.some((q) => q.done)).map((e) =>
      `${e.name} ${e.sets.filter((q) => q.done).map((q) => `${q.w ? q.w + "x" : ""}${q.r}${q.rpe ? `(${q.rpe})` : ""}`).join(" ")}`).join("; "));
  const health = (w.health || []).slice(-14).map((h) => `${h.date}: sleep ${hm(h.sleep)}${h.hrv ? `, HRV ${Math.round(h.hrv)}` : ""}${h.rhr ? `, RHR ${Math.round(h.rhr)}` : ""}${h.protein ? `, protein ${Math.round(h.protein)} g` : ""}`);
  const checkins = (D.checkins || []).filter((c) => c.date >= daysAgo(10)).map((c) => `${c.date}: soreness ${c.level}/10${c.areas?.length ? ` in ${c.areas.join(", ")}` : ""}`);
  const loads = (D.loads || []).filter((l) => l.date >= daysAgo(10)).map((l) => `${l.date}: ${l.title || "practice/game"} ${l.min} min at ${l.rpe}/10`);
  const sched = (w.schedule || []).map((e) => `${new Date(e.start).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} ${e.kind}: ${e.title || ""}`);
  const week = (wid.days || []).map((d) => `${d.date} ${d.title}${d.am ? ` (morning: ${d.am})` : ""}`);
  const todayEx = wid.date === today ? (wid.ex || []).map((e) => `${e.n} ${e.s}${e.w ? ` at ${e.w} lb` : ""}`) : [];
  const sessionsList = P ? Object.entries(P.sessions).map(([k, S]) => `${k} "${S.title}" (${S.kind}): ${(S.ex || []).map((e) => e.name).join(", ")}`) : [];
  return [
    `Now: ${new Date().toLocaleString("en-US", { dateStyle: "full", timeStyle: "short" })} (local time).`,
    `ABOUT ME\n${w.about || D.settings?.about || "(not filled in)"}`,
    `TODAY${wid.date === today ? `: ${(wid.days || [])[0]?.title || ""}. Readiness ${wid.ready ? `${wid.ready.score} (${wid.ready.t})` : "not checked in yet"}.` : " (the app hasn't synced today yet)."}${todayEx.length ? `\nToday's lifts with suggested weights: ${todayEx.join("; ")}` : ""}${(D.tweaks || {})[today] ? `\nAlready changed today: ${JSON.stringify(D.tweaks[today])}` : ""}`,
    `THIS WEEK: ${wid.week ?? "?"} of ${wid.planned ?? "?"} lifts done, ${wid.sets ?? "?"} hard sets, ${wid.prs ?? 0} PRs, streak ${wid.streak ?? 0} weeks.\nNext 7 days: ${week.join(" | ")}`,
    `CALENDAR\n${sched.join("\n") || "(none)"}`,
    `RECENT LIFTS (weight x reps, effort)\n${sessions.join("\n") || "(none yet)"}`,
    `WATCH DATA\n${health.join("\n") || "(none)"}`,
    `SORENESS CHECK-INS\n${checkins.join("\n") || "(none)"}`,
    `PRACTICES AND GAMES LOGGED\n${loads.join("\n") || "(none)"}`,
    `SCORES TODAY (0-100): ${wid.scores ? `sleep ${wid.scores.sleep ?? "?"} [${(wid.scores.sleepParts || []).join("; ")}]${wid.scores.stages ? `, stages deep ${wid.scores.stages.deep}m REM ${wid.scores.stages.rem}m core ${wid.scores.stages.core}m awake ${wid.scores.stages.awake}m, ${wid.scores.stages.wakeups} wake-ups` : ""}; recovery ${wid.scores.recovery ?? "?"}; strain ${wid.scores.strain} (today's target ${wid.scores.strainTarget?.join(" to ")}); energy bank ${wid.scores.energyNow} now, about ${wid.scores.energyAtBed} by bedtime` : "(none yet)"}`,
    `FORECAST (from Watch data and the user's own history): ${wid.forecast ? `strength today ${wid.forecast.strengthPct ?? "?"}% vs usual (${wid.forecast.learnedFrom >= 6 ? `learned from ${wid.forecast.learnedFrom} lift days` : "starting guess, not learned yet"}); tomorrow's readiness ${wid.forecast.tomorrowUsual ?? "?"} with usual sleep, ${wid.forecast.tomorrowWithTargetSleep ?? "?"} with target sleep` : "(none yet)"}`,
    `STRENGTH (estimated max, 4-week change): ${(wid.strength || []).map((x) => `${x.n} ${x.now} lb (${x.ch >= 0 ? "+" : ""}${x.ch})`).join(", ") || "(not enough data)"}`,
    `PROGRAM SESSIONS: ${sessionsList.join(" | ")}`,
    `EQUIPMENT: bar ${D.settings?.bar ?? 35} lb, plates ${(D.settings?.plates || []).join("/")} lb, dumbbells ${(D.settings?.dumbbells || [5, 8, 10, 20]).join("/")} lb per hand.`,
  ].join("\n\n");
}

const RULES = `You are Atlas, the coach inside Rep, a personal strength-training app. You are a calm, practical mentor.
Write like a good coach texting: short, plain, warm, specific to the data. Briefly explain the why. No hype, no emoji, no em dashes.
Use the brief below. Never invent numbers that aren't in it. If data is missing, say what would help.
Safety: follow every injury, PT rule and limit in ABOUT ME. Never push through sharp or pinching pain;
suggest a swap or skipping the exercise and checking with a physical therapist. You are not a doctor; don't diagnose.`;

const ACTIONS = `Reply with ONLY a JSON object, no other text:
{"reply": "<your message>",
 "actions": [ ...optional, only when the user asks to change or log something, or a change is clearly needed... ]}
How the reply looks in the app:
- Open with the answer in 1 or 2 short sentences (under 35 words). For a quick question, that's the whole reply. Never write a paragraph longer than 2 sentences.
- For a plan, a review or advice about several lifts, follow with sections. Each starts with "## <short title>" on its own line
  (an exercise name, "Sleep", "Next week"...). Under it, '- Label: value' lines become neat stat rows (e.g. "- Last week: 135 × 10, 10, 9",
  "- Today: 140 lb"), then at most one short sentence of why. Two to four sections at most.
- Write weights as "140 lb" and sets as "135 × 10". Use **bold** only for the one thing that matters most.
Action types (the user taps Apply before anything changes):
- {"type":"tweak","label":"<short button title>","date":"YYYY-MM-DD (default today)","changes":[{"ex":"<exercise name from today's list>","swap":"<new exercise name>"?,"sets":<number>?,"weight":<lb>?,"drop":true?,"why":"<a few words>"}]}
- {"type":"log","label":"<short title>","date":"YYYY-MM-DD","title":"<session name>","entries":[{"ex":"<exercise name>","sets":[{"w":<lb or 0>,"r":<reps>}]}]}
Use only equipment the user owns. Weights must be loadable with their plates and dumbbells.`;

// claude runs lean: no MCP servers and only one harmless tool, so each reply costs as little of your plan as possible
function runClaude(prompt) {
  return new Promise((resolve, reject) => {
    const exe = CFG.claude || "claude", shell = !/\.exe$/i.test(exe);
    const p = spawn(exe, ["-p", "--output-format", "json", "--strict-mcp-config", "--tools", "Read", "--system-prompt", RULES, ...(CFG.flags || [])], { cwd: HERE, shell, windowsHide: true });
    let out = "", err = "";
    const kill = setTimeout(() => { p.kill(); reject(new Error("claude timed out")); }, 180e3);
    p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => {
      clearTimeout(kill);
      try { const j = JSON.parse(out); if (j.is_error) throw new Error(j.result || "claude error"); resolve(j.result || ""); }
      catch (e) { reject(new Error(`claude exit ${code}: ${(err || out).slice(0, 300)}`)); }
    });
    p.stdin.end(prompt);
  });
}
const parseJSON = (t) => { const a = t.indexOf("{"), b = t.lastIndexOf("}"); if (a < 0 || b < a) return null; try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; } };

async function answer(m, w) {
  const thread = (w.thread || []).filter((x) => x.body !== m.body).slice(-10).map((x) => `${x.role === "user" ? "User" : "Atlas"}: ${x.body}`).join("\n");
  const prompt = `${ACTIONS}\n\n=== BRIEF ===\n${await brief(w)}\n\n=== RECENT CHAT ===\n${thread || "(new conversation)"}\n\n=== NEW MESSAGE ===\nUser: ${m.body}`;
  const raw = await runClaude(prompt), j = parseJSON(raw);
  const reply = j?.reply || raw.trim(), actions = Array.isArray(j?.actions) && j.actions.length ? j.actions : null;
  await rpc("atlas_reply", { p_token: CFG.token, p_reply_to: m.id, p_body: reply.slice(0, 4000), p_actions: actions });
  log("answered", m.id, actions ? `with ${actions.length} action(s)` : "");
}

// ── insights: each morning a line for Today, Body and Progress; a check-in on Sunday evening ──
async function insights(w, kind) {
  const ask = kind === "week"
    ? `Write my weekly check-in. Review this week against the plan: lifts done, progress on main lifts, sleep, soreness, practices and games. Then say what to change next week, if anything. 4 to 7 short sentences or '- ' lines.`
    : `Write three short insights, one for each screen of my app. Each is 1 or 2 sentences, specific to my data, with the why.
- "today": what matters most for today's training. First sentence under 12 words and punchy (it's shown as a headline);
  at most one more short sentence.
- "body": recovery, soreness and sleep
- "progress": strength trends, consistency, what's working or stalling
- "cards": 2 or 3 insight cards for the Atlas screen, each { "stat": a short number like "+8%", "7h40", "3/5", "unit": 1 word,
  "t": title under 6 words, "d": one line under 16 words with the why or what to do, "tone": "good" | "watch" | "warn" | "info" }.
  Only real patterns from the data (sleep, HRV trend, strain vs recovery, strength trends, consistency). No generic tips.
- "lift": if there's a lift today, one short cue per exercise on today's list, shown under it during the workout (under 20 words each:
  what to aim for today given last time, effort and readiness, or a form focus). Keys are the exact exercise names. {} if no lift.`;
  const fmt = kind === "week" ? `Reply with ONLY JSON: {"week": "<text>"}` : `Reply with ONLY JSON: {"today": "...", "body": "...", "progress": "...", "cards": [{"stat": "...", "unit": "...", "t": "...", "d": "...", "tone": "..."}], "lift": {"<exercise name>": "<cue>"}}`;
  const j = parseJSON(await runClaude(`${fmt}\n\n=== BRIEF ===\n${await brief(w)}\n\n=== TASK ===\n${ask}`));
  if (!j) throw new Error("insights: no JSON");
  for (const [topic, body] of Object.entries(j)) {
    const text = (topic === "lift" || topic === "cards") && body && typeof body === "object" ? (Object.keys(body).length ? JSON.stringify(body) : "") : typeof body === "string" ? body.trim() : "";
    if (text) await rpc("atlas_note", { p_token: CFG.token, p_topic: topic, p_body: text.slice(0, 1200) });
  }
  log("wrote", kind, Object.keys(j).join(","));
}

let busy = false;
async function tick() {
  if (busy) return; busy = true;
  try {
    const w = await rpc("atlas_work", { p_token: CFG.token });
    for (const m of w.pending || []) {
      try { await answer(m, w); }
      catch (e) { log("answer failed", m.id, e.message); await rpc("atlas_fail", { p_token: CFG.token, p_id: m.id }).catch(() => {}); }
    }
    const now = new Date(), today = isoLocal(now), hr = now.getHours() + now.getMinutes() / 60;
    if (hr >= 6.5 && state.daily !== today && w.data) { state.daily = today; saveState(); await insights(w, "daily").catch((e) => log("daily failed", e.message)); }
    if (now.getDay() === 0 && hr >= 19 && state.weekly !== today && w.data) { state.weekly = today; saveState(); await insights(w, "week").catch((e) => log("weekly failed", e.message)); }
  } catch (e) { log("tick failed", e.message); }
  busy = false;
}

log("Atlas worker started");
await tick();
setInterval(tick, 3000);
