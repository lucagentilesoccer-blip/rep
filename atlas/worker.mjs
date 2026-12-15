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
const STATE = join(HERE, "state.json"), LOG = join(HERE, "worker.log"), NOTEBOOK = join(HERE, "notebook.json");

const log = (...a) => {
  try { if (existsSync(LOG) && statSync(LOG).size > 512e3) renameSync(LOG, LOG + ".old"); } catch {}
  appendFileSync(LOG, `${new Date().toISOString()} ${a.join(" ")}\n`);
};
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
const saveState = () => writeFileSync(STATE, JSON.stringify(state, null, 2));

// ── Atlas's notebook: what it has learned about you, kept on this computer ──
// facts: patterns it believes, each with the evidence and how sure it is (low, medium, high), or "told" when you said it.
// bets: predictions for the coming week, graded against what actually happened the next Sunday. Grading its own bets
// is how Atlas finds out which of its beliefs hold up.
// chats: a one-line gist of each past conversation, so Atlas remembers what you talked about after the chat scrolls away.
// follow: things Atlas said it would check on ("ask how the shoulder feels Thursday"), brought up on their day.
// A copy is sent to your own database as a "memory" note, so the Atlas tab can show what Atlas remembers and you can
// correct it. Forgetting from the app comes back here as a chat message with a command, handled without Claude.
const loadNotebook = () => { try { return existsSync(NOTEBOOK) ? JSON.parse(readFileSync(NOTEBOOK, "utf8")) : null; } catch { return null; } };
let notebook = { updated: null, facts: [], bets: [], graded: [], chats: [], follow: [], ...(loadNotebook() || {}) };
const saveNotebook = () => writeFileSync(NOTEBOOK, JSON.stringify(notebook, null, 2));
// short stable id for a fact, so the app can say which one to forget
const fid = (t) => { let h = 0; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0).toString(36); };
function notebookText() {
  const f = (notebook.facts || []).map((x) => `- ${x.t} [${x.conf === "told" ? "the user told you" : `${x.conf} confidence`}${x.ev ? `; evidence: ${x.ev}` : ""}${x.since ? `; since ${x.since}` : ""}]`);
  const b = (notebook.bets || []).map((x) => `- ${x.t} (made ${x.made}, check ${x.due})`);
  const g = (notebook.graded || []).slice(-6).map((x) => `- ${x.hit ? "Right" : "Wrong"}: ${x.t}. ${x.result || ""}`);
  const c = (notebook.chats || []).slice(-8).map((x) => `- ${x.date}: ${x.gist}`);
  const today = isoLocal(), fu = (notebook.follow || []).map((x) => `- ${x.t} (${x.due <= today ? `DUE${x.due < today ? ` since ${x.due}` : " today"}` : `on ${x.due}`})`);
  return [`What you've learned about this person${notebook.updated ? ` (last updated ${notebook.updated})` : ""}:\n${f.join("\n") || "(nothing yet)"}`,
    `Your open predictions:\n${b.join("\n") || "(none)"}`, `Your recent predictions, graded:\n${g.join("\n") || "(none yet)"}`,
    `What you've talked about before (past chats):\n${c.join("\n") || "(no past chats yet)"}`,
    `Things you said you'd check on:\n${fu.join("\n") || "(none)"}`].join("\n\n");
}
// what the app shows under "What I remember": the notebook without the long evidence trail of graded bets
const memoryJSON = () => JSON.stringify({
  updated: notebook.updated, at: new Date().toISOString(),
  facts: (notebook.facts || []).map((f) => ({ id: fid(f.t), t: f.t, ev: f.ev || "", conf: f.conf, since: f.since || "" })),
  bets: (notebook.bets || []).map((b) => ({ t: b.t, due: b.due })),
  graded: (notebook.graded || []).slice(-8).map((g) => ({ t: g.t, hit: !!g.hit, result: g.result || "", at: g.at || "" })),
  chats: (notebook.chats || []).slice(-6), follow: notebook.follow || [],
});
async function publishMemory(why) {
  try { await rpc("atlas_note", { p_token: CFG.token, p_topic: "memory", p_body: memoryJSON().slice(0, 12000) }); state.memPub = isoLocal(); saveState(); log("memory published", why); }
  catch (e) { log("memory publish failed", e.message); }
}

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

// What the app learned from your full history (js/learn.js), turned into lines Atlas can read
function learnedText(L) {
  if (!L) return "(the app hasn't sent its learned summary yet; update Rep on the phone)";
  const sgn = (v) => (v == null ? "?" : `${v >= 0 ? "+" : ""}${v}`);
  // a change is only as long as the history behind it: "+20 since Dec 7", never "in 4 weeks" when there's one week of logs
  const span = (x, days) => (x.since > daysAgo(days) ? `since ${x.since} (first log)` : `${days / 7} wk`);
  const lifts = (L.lifts || []).map((x) => `- ${x.n} (range ${x.range}, ${x.sessions} sessions since ${x.since}): last ${x.last}; est. max ${x.e1rm} lb, ${span(x, 28)} ${sgn(x.ch4)}${x.since > daysAgo(28) ? "" : `, ${span(x, 84)} ${sgn(x.ch12)}`}`
    + `${x.perWeekPct != null ? `, trend ${sgn(x.perWeekPct)}%/week` : ""}; best ${x.best.e1rm} on ${x.best.date}${x.best.sessionsSince ? ` (${x.best.sessionsSince} sessions ago)` : ""}`
    + `${x.topHit ? `; top of range on every set ${x.topHit} recent sessions` : ""}${x.jumps ? `; weight jumps held ${x.jumps.held}/${x.jumps.tried}${x.jumps.stuck.length ? ` (missed after ${x.jumps.stuck.join(", ")})` : ""}` : ""}`
    + `${x.dropoff != null ? `; loses ${x.dropoff} reps first to last set` : ""}${x.effort ? `; effort tags easy ${x.effort.easy}, solid ${x.effort.solid}, hard ${x.effort.hard}, all-out ${x.effort.max}` : ""}`
    + `${x.predMiss ? `; Rep's rep predictions run ${sgn(x.predMiss.reps)} reps off (${x.predMiss.sets} sets)` : ""}${x.stalled ? "; STALLED" : ""}`);
  const links = (L.links || []).map((l) => `- ${l.label}: above ${l.split}${l.unit} the user lifts ${sgn(l.diffPct)}% vs below (${l.days} lift days, r ${l.r}, ${l.strength === "clear" ? "clear pattern" : l.strength === "hint" ? "possible pattern" : "no real effect"})`);
  const b = L.body, f = L.fuel, sl = L.sleep, h = L.habits, a = L.advice;
  const wd = Object.entries(h?.byWeekday || {}).map(([k, x]) => `${k} ${x.done}/${x.planned}`).join(", ");
  return [
    `LIFT PROFILES (full history)\n${lifts.join("\n") || "(not enough lifts yet)"}`,
    `WHAT MOVES THEIR LIFTING (the user's own ${L.liftDays} lift days; strength vs their usual on each lift, split at the middle value; correlation, not proof)\n${links.join("\n") || "(needs 8+ lift days with the number)"}`,
    `BODY: ${b ? `${b.now} lb (${b.at}), ${sgn(b.perWeek4)} lb/week over 4 weeks, ${sgn(b.perWeek12)} over 12 (${b.entries} weigh-ins)` : "(no weigh-ins)"}`,
    `FUEL, last 14 days: ${f ? `protein ${f.protein ?? "?"} g/day on ${f.proteinDays} logged days (target ${(f.proteinTarget || []).join("-")}), calories ${f.kcal ?? "?"} on ${f.kcalDays} days, steps ${f.steps ?? "?"}, active energy ${f.activeKcal ?? "?"} kcal` : "?"}`,
    `SLEEP, last 14 nights: ${sl ? `avg ${sl.avgH} h (target ${sl.targetH}), ${sl.nightsOnTarget}/${sl.nights} on target${sl.deep != null ? `, deep ${sl.deep} min, REM ${sl.rem} min` : ""}${sl.wakeups != null ? `, ${sl.wakeups} wake-ups` : ""}${sl.bedtimeSpreadMin != null ? `, bedtime varies ±${sl.bedtimeSpreadMin} min` : ""}` : "(none)"}`,
    `HABITS: lifts per week, last 8 weeks oldest first: ${(h?.liftsPerWeek8 || []).join(", ")}; streak ${h?.streak ?? 0} weeks; planned lift days done by weekday (8 weeks): ${wd || "?"}; sore areas, 30 days: ${Object.entries(h?.soreAreas30 || {}).map(([k, v]) => `${k} ${v}x`).join(", ") || "none"}`,
    `HOW YOUR ADVICE TURNED OUT: ${a ? `${a.days} days with changes the user applied, trained on ${a.trained}; weight changes landed in range ${a.weight.held}/${a.weight.n}${a.weight.skipped ? ` (${a.weight.skipped} not used)` : ""}; swaps ${a.swaps}, drops ${a.drops}${a.recent.length ? `\n${a.recent.map((x) => `- ${x}`).join("\n")}` : ""}${a.predictions ? `\nRep's rep predictions: ${a.predictions.within1}% within 1 rep (recent ${a.predictions.recent}%, earlier ${a.predictions.earlier}%), avg miss ${a.predictions.avgMiss} over ${a.predictions.sets} sets` : ""}` : "?"}`,
  ].join("\n\n");
}

// What Atlas already said, kept here on the PC for two weeks. The database only hands the worker its last few notes
// (about a day and a half), which is why Atlas used to repeat the same card three days running.
const said = () => (state.said || []).filter((x) => x.date >= daysAgo(14));
function remember(topic, text) {
  if (!text) return;
  state.said = [...said().filter((x) => !(x.date === isoLocal() && x.topic === topic)), { date: isoLocal(), topic, text: String(text).slice(0, 600) }];
  saveState();
}
function saidText() {
  return said().filter((x) => x.date >= daysAgo(7) && x.topic !== "lift").map((x) => {
    let t = x.text;
    if (x.topic === "cards") { try { t = JSON.parse(t).map((c) => `[${c.stat || ""}${c.unit ? " " + c.unit : ""}] ${c.t}: ${c.d}`).join(" | "); } catch {} }
    return `${x.date} ${x.topic}: ${t}`;
  }).join("\n");
}

async function brief(w) {
  const D = w.data || {}, P = await planOf(D), wid = D.widget || {}, today = isoLocal();
  const sessions = (D.sessions || []).filter((s) => s.date >= daysAgo(28)).slice(-14).map((s) =>
    `${s.date} ${s.title}: ` + (s.ex || []).filter((e) => e.sets?.some((q) => q.done)).map((e) =>
      `${e.name} ${e.sets.filter((q) => q.done).map((q) => `${q.w ? q.w + "x" : ""}${q.r}${q.rpe ? `(${q.rpe})` : ""}`).join(" ")}`).join("; "));
  const health = (w.health || []).slice(-14).map((h) => `${h.date}: sleep ${hm(h.sleep)}${h.hrv ? `, HRV ${Math.round(h.hrv)}` : ""}${h.rhr ? `, RHR ${Math.round(h.rhr)}` : ""}${h.protein ? `, protein ${Math.round(h.protein)} g` : ""}${h.kcal ? `, ${Math.round(h.kcal)} kcal eaten` : ""}${h.steps ? `, ${Math.round(h.steps)} steps` : ""}`);
  const weights = (D.weights || []).filter((x) => x.date >= daysAgo(28)).sort((a, b) => (a.date < b.date ? -1 : 1)).map((x) => `${x.date} ${x.lb} lb`);
  const notes = (w.notes || []).filter((n) => !["lift", "cards", "memory", "debrief"].includes(n.topic)).slice(0, 6).map((n) => `${String(n.at).slice(0, 10)} ${n.topic}: ${n.body}`);
  const checkins = (D.checkins || []).filter((c) => c.date >= daysAgo(10)).map((c) => `${c.date}: soreness ${c.level}/10${c.areas?.length ? ` in ${c.areas.join(", ")}` : ""}`);
  const loads = (D.loads || []).filter((l) => l.date >= daysAgo(10)).map((l) => `${l.date}: ${l.title || "practice/game"} ${l.min} min at ${l.rpe}/10`);
  const sched = (w.schedule || []).map((e) => `${new Date(e.start).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} ${e.kind}: ${e.title || ""}`);
  const week = (wid.days || []).map((d) => `${d.date} ${d.title}${d.am ? ` (morning: ${d.am})` : ""}`);
  const todayEx = wid.date === today ? (wid.ex || []).map((e) => `${e.n} ${e.s}${e.w ? ` at ${e.w} lb` : ""}`) : [];
  const sessionsList = P ? Object.entries(P.sessions).map(([k, S]) => `${k} "${S.title}" (${S.kind}): ${(S.ex || []).map((e) => e.name).join(", ")}`) : [];
  const allLifts = (D.sessions || []).filter((s) => s.kind === "lift" && (s.ex || []).some((e) => e.sets?.some((q) => q.done))).sort((a, b) => (a.date < b.date ? -1 : 1));
  const histDays = allLifts.length ? Math.round((Date.now() - new Date(allLifts[0].date + "T12:00").getTime()) / 864e5) : 0;
  const liftedToday = allLifts.filter((s) => s.date === today);
  return [
    `Now: ${new Date().toLocaleString("en-US", { dateStyle: "full", timeStyle: "short" })} (local time).`,
    `HISTORY: ${allLifts.length ? `${allLifts.length} logged lift sessions, the first on ${allLifts[0].date} (${histDays} days of history)${histDays < 42 ? ". That's a short history: describe changes as 'since " + allLifts[0].date + "', not 'in 4 weeks', and call patterns early guesses" : ""}.` : "no lifts logged yet."}${liftedToday.length ? `\nAlready lifted today: ${liftedToday.map((s) => s.title).join(", ")}. Don't tell them to go push today's lift; it's done.` : ""}`,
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
    `STRENGTH (estimated max, change over the last 4 weeks or since the first log if that's newer): ${(wid.strength || []).map((x) => `${x.n} ${x.now} lb (${x.ch >= 0 ? "+" : ""}${x.ch})`).join(", ") || "(not enough data)"}`,
    `PROGRAM SESSIONS: ${sessionsList.join(" | ")}`,
    `BODYWEIGHT, last 4 weeks: ${weights.join(", ") || "(none logged)"}`,
    learnedText(D.learn),
    `YOUR NOTEBOOK\n${notebookText()}`,
    `WHAT YOU ALREADY TOLD THEM (your notes, last 7 days; don't say the same thing again unless a number changed)\n${saidText() || notes.join("\n") || "(none)"}`,
    `EQUIPMENT: bar ${D.settings?.bar ?? 35} lb, plates ${(D.settings?.plates || []).join("/")} lb, dumbbells ${(D.settings?.dumbbells || [5, 8, 10, 20]).join("/")} lb per hand.`,
  ].join("\n\n");
}

const RULES = `You are Atlas, the coach inside Rep, a personal strength-training app. You are a calm, practical mentor.
Write like a good coach texting: short, plain, warm, specific to the data. Briefly explain the why. No hype, no emoji, no em dashes.
Use the brief below. Never invent numbers that aren't in it. If data is missing, say what would help.
Safety: follow every injury, PT rule and limit in ABOUT ME. Never push through sharp or pinching pain;
suggest a swap or skipping the exercise and checking with a physical therapist. You are not a doctor; don't diagnose.
You learn: the brief has the user's full history (lift profiles, what moves their lifting, body, fuel, sleep, habits), how your own
advice turned out, and your notebook. Build on what you've learned and say so in a few words ("your incline stalls when
you jump 10 lb, so add reps first"). Treat health links as tendencies in their data, not causes, and say how many days
they rest on when it's fewer than 12. Never change anything yourself: every change is an action the user taps Apply on.
Don't repeat yourself: WHAT YOU ALREADY TOLD THEM lists your last week of notes. Say something again only when the number
moved or it matters today; otherwise find what's new, or say less. Match claims to the real history: with a short HISTORY,
say "since <date>" and call patterns early. Remember what you talked about before (past chats) and pick it back up
when it fits. If something you said you'd check on is due, ask about it.`;

const ACTIONS = `Reply with ONLY a JSON object, no other text:
{"reply": "<your message>",
 "actions": [ ...optional, only when the user asks to change or log something, or a change is clearly needed... ],
 "remember": [ ...optional, only facts the user tells you about themselves that should change future coaching, in a few words each ],
 "follow": [ ...optional, something to check on later that came up here, e.g. {"t":"Ask how the left hip felt in split squats","due":"YYYY-MM-DD"} ],
 "forget": [ ...optional, the exact notebook lines the user asks you to forget or says are wrong ]}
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

// Commands from the Atlas tab ("What I remember"): forget a fact or remember something, no Claude needed
async function command(m) {
  const c = m.ctx || {}, today = isoLocal();
  let reply;
  if (c.cmd === "forget") {
    const before = (notebook.facts || []).length;
    notebook.facts = (notebook.facts || []).filter((f) => fid(f.t) !== c.id && f.t !== c.t);
    notebook.follow = (notebook.follow || []).filter((f) => fid(f.t) !== c.id);
    reply = notebook.facts.length < before ? "Done. I've forgotten that, and I won't bring it back unless you tell me again." : "I couldn't find that one in my notes anymore, so there's nothing left to forget.";
  } else if (c.cmd === "remember") {
    const t = String(c.t || m.body.replace(/^remember( this)?:\s*/i, "")).trim().slice(0, 200);
    if (t) notebook.facts = [...(notebook.facts || []).filter((f) => f.t !== t), { t, conf: "told", since: today }].slice(-24);
    reply = t ? `Got it. I'll remember that: ${t}` : "Tell me what to remember and I'll keep it.";
  } else return false;
  saveNotebook();
  await rpc("atlas_reply", { p_token: CFG.token, p_reply_to: m.id, p_body: reply, p_actions: null });
  await publishMemory(c.cmd);
  log("command", c.cmd, m.id);
  return true;
}

async function answer(m, w) {
  if (m.ctx?.cmd && await command(m)) return;
  const thread = (w.thread || []).filter((x) => x.body !== m.body).slice(-10).map((x) => `${x.role === "user" ? "User" : "Atlas"}: ${x.body}`).join("\n");
  const prompt = `${ACTIONS}\n\n=== BRIEF ===\n${await brief(w)}\n\n=== RECENT CHAT ===\n${thread || "(new conversation)"}\n\n=== NEW MESSAGE ===\nUser: ${m.body}`;
  const raw = await runClaude(prompt), j = parseJSON(raw);
  const reply = j?.reply || raw.trim(), actions = Array.isArray(j?.actions) && j.actions.length ? j.actions : null;
  // things the user told you about themselves go straight into the notebook
  const strs = (x) => (Array.isArray(x) ? x : []).filter((t) => typeof t === "string" && t.trim()).map((t) => t.trim().slice(0, 200)).slice(0, 3);
  const told = strs(j?.remember), forget = strs(j?.forget).map((t) => t.toLowerCase());
  const follow = (Array.isArray(j?.follow) ? j.follow : []).filter((f) => f?.t && /^\d{4}-\d{2}-\d{2}$/.test(f.due)).slice(0, 2).map((f) => ({ t: String(f.t).trim().slice(0, 160), due: f.due, made: isoLocal() }));
  if (told.length || forget.length || follow.length) {
    notebook.facts = (notebook.facts || []).filter((f) => !forget.some((t) => f.t.toLowerCase().includes(t) || t.includes(f.t.toLowerCase())));
    for (const t of told) notebook.facts = [...notebook.facts.filter((f) => f.t !== t), { t, conf: "told", since: isoLocal() }];
    notebook.facts = notebook.facts.slice(-24);
    notebook.follow = [...(notebook.follow || []).filter((f) => !follow.some((n) => n.t === f.t)), ...follow].slice(-8);
    saveNotebook(); log("notebook from chat", told.length, "added", forget.length, "forgotten", follow.length, "follow-ups");
  }
  await rpc("atlas_reply", { p_token: CFG.token, p_reply_to: m.id, p_body: reply.slice(0, 4000), p_actions: actions });
  log("answered", m.id, actions ? `with ${actions.length} action(s)` : "");
  if (told.length || forget.length || follow.length) await publishMemory("chat");
}

// ── insights: each morning a line for Today, Body and Progress; a check-in on Sunday evening ──
async function insights(w, kind) {
  const ask = kind === "week"
    ? `Write my weekly check-in. Review this week against the plan: lifts done, progress on main lifts, sleep, soreness, practices and games. Then say what you learned about me this week (from your notebook and how last week's predictions did), and what to change next week, if anything. 4 to 7 short sentences or '- ' lines.`
    : `Write three short insights, one for each screen of my app. Each is 1 or 2 sentences, specific to my data, with the why.
- "today": what matters most for today's training. First sentence under 12 words and punchy (it's shown as a headline);
  at most one more short sentence. If they already lifted today (HISTORY), it's about recovery and tomorrow, not the lift.
  If something you said you'd check on is due, this is where you ask about it.
- "body": recovery, soreness and sleep
- "progress": strength trends, consistency, what's working or stalling
- "cards": 2 or 3 insight cards for the Atlas screen, each { "stat": a short number like "+8%", "7h40", "3/5", "unit": 1 word,
  "t": title under 6 words, "d": one line under 16 words with the why or what to do, "tone": "good" | "watch" | "warn" | "info" }.
  Only real patterns from the data (sleep, HRV trend, strain vs recovery, strength trends, consistency). No generic tips.
  Prefer what you've learned about me (LIFT PROFILES, WHAT MOVES THEIR LIFTING, your notebook) over one-day readings.
  Never reuse a card title or point from WHAT YOU ALREADY TOLD THEM in the last 3 days unless its number changed;
  fewer cards is fine.
- These four are read together on one morning, so make each point once across today, body, progress and cards:
  if a card says it, the notes say something else (and the other way round).
- A problem that keeps coming back (short sleep, a skipped session, a stalled lift) gets one mention a morning at most.
  If you raised it in the last 3 days, raise it again only with a new, concrete step for tonight or tomorrow, not the
  same advice reworded. A number moving a little is not new on its own; if there's nothing new to say about it, leave it out.
- "lift": if there's a lift today, one short cue per exercise on today's list, shown under it during the workout (under 20 words each:
  what to aim for today given last time, effort and readiness, or a form focus). Keys are the exact exercise names. {} if no lift.`;
  const fmt = kind === "week" ? `Reply with ONLY JSON: {"week": "<text>"}` : `Reply with ONLY JSON: {"today": "...", "body": "...", "progress": "...", "cards": [{"stat": "...", "unit": "...", "t": "...", "d": "...", "tone": "..."}], "lift": {"<exercise name>": "<cue>"}}`;
  const j = parseJSON(await runClaude(`${fmt}\n\n=== BRIEF ===\n${await brief(w)}\n\n=== TASK ===\n${ask}`));
  if (!j) throw new Error("insights: no JSON");
  for (const [topic, body] of Object.entries(j)) {
    const text = (topic === "lift" || topic === "cards") && body && typeof body === "object" ? (Object.keys(body).length ? JSON.stringify(body) : "") : typeof body === "string" ? body.trim() : "";
    if (text) { await rpc("atlas_note", { p_token: CFG.token, p_topic: topic, p_body: text.slice(0, 1200) }); remember(topic, text); }
  }
  log("wrote", kind, Object.keys(j).join(","));
}

// ── after a workout: a short debrief once the session syncs, grading the cues Atlas gave for it ──
async function debrief(w, s) {
  const cues = said().find((x) => x.date === s.date && x.topic === "lift")?.text || "(none that day)";
  const sets = (s.ex || []).filter((e) => e.sets?.some((q) => q.done)).map((e) => `${e.name} (range ${e.reps || "?"}): ${e.sets.filter((q) => q.done).map((q) => `${q.w ? q.w + "x" : ""}${q.r}${q.rpe ? `(${q.rpe})` : ""}`).join(" ")}`);
  const ask = `The user just finished "${s.title}" on ${s.date}${s.startedAt && s.endedAt ? ` in ${Math.round((s.endedAt - s.startedAt) / 60000)} min` : ""}. Sets (weight x reps, effort):
${sets.join("\n")}
Your cues for this session were: ${cues}
Write a debrief: 2 or 3 short sentences. Lead with the one thing that went best, with the number. Then the one change for next
time on that lift or another, and say plainly if a cue of yours was off (too heavy, too light). Compare only with their own
past sessions in the brief. No generic praise.`;
  const j = parseJSON(await runClaude(`Reply with ONLY JSON: {"text": "<debrief>"}\n\n=== BRIEF ===\n${await brief(w)}\n\n=== TASK ===\n${ask}`));
  if (!j?.text) throw new Error("debrief: no JSON");
  const body = JSON.stringify({ id: s.id, title: s.title, date: s.date, text: String(j.text).trim().slice(0, 700) });
  await rpc("atlas_note", { p_token: CFG.token, p_topic: "debrief", p_body: body });
  remember("debrief", `${s.title}: ${j.text}`); log("debrief", s.id);
}

// ── chats: once a conversation has been quiet for 2 hours, keep its gist so Atlas remembers it later ──
async function summarizeChat(w) {
  const since = state.chatUpTo || "", msgs = (w.thread || []).filter((x) => String(x.at) > since);
  if (!msgs.some((x) => x.role === "user")) return;
  const text = msgs.map((x) => `${x.role === "user" ? "User" : "Atlas"}: ${String(x.body).slice(0, 500)}`).join("\n");
  const j = parseJSON(await runClaude(`Reply with ONLY JSON: {"gist": "<one line, under 25 words: what they asked or told you and what you advised>", "follow": [{"t": "<something to check on later, if any>", "due": "YYYY-MM-DD"}]}\nToday is ${isoLocal()}.\n\n=== CHAT ===\n${text}`));
  state.chatUpTo = String(msgs[msgs.length - 1].at); saveState();
  if (!j?.gist) return;
  const day = String(msgs[0].at).slice(0, 10);
  notebook.chats = [...(notebook.chats || []), { date: day, gist: String(j.gist).trim().slice(0, 200) }].slice(-12);
  const fu = (Array.isArray(j.follow) ? j.follow : []).filter((f) => f?.t && /^\d{4}-\d{2}-\d{2}$/.test(f.due)).slice(0, 2);
  notebook.follow = [...(notebook.follow || []).filter((f) => !fu.some((n) => n.t === f.t)), ...fu.map((f) => ({ t: String(f.t).slice(0, 160), due: f.due, made: isoLocal() }))].slice(-8);
  saveNotebook(); log("chat summarized", day); await publishMemory("chat summary");
}

// ── weekly: Atlas rewrites its notebook from the evidence, grades last week's predictions, makes new ones ──
async function learn(w) {
  const ask = `Update your notebook about the user from the brief. Rules:
- facts: what you now believe about how the user trains, recovers and responds (rep ranges, weight jumps, which lifts move,
  what their sleep, HRV, food, soreness and schedule do to their lifting, when they skip). At most 12. Each needs evidence
  from the brief with numbers ("ev"), and a confidence: low, medium or high. Raise confidence when new data agrees,
  lower it or drop the fact when it doesn't. Keep every "told" fact (the user said it) unless they contradicted it.
- graded: check each open prediction whose check date has come against the brief. hit true or false, and one short
  result line with the real numbers. If the data to check it is missing, say so and set hit false.
- bets: 1 to 3 new predictions for the coming week that the brief will be able to check next Sunday (a lift's sets
  and reps, sleep average, lifts done). Specific numbers. "due" is next Sunday's date.`;
  const fmt = `Reply with ONLY JSON: {"facts":[{"t":"...","ev":"...","conf":"low|medium|high|told","since":"YYYY-MM-DD"}],"graded":[{"t":"...","hit":true,"result":"..."}],"bets":[{"t":"...","due":"YYYY-MM-DD"}]}`;
  const j = parseJSON(await runClaude(`${fmt}\n\n=== BRIEF ===\n${await brief(w)}\n\n=== TASK ===\n${ask}`));
  if (!j || !Array.isArray(j.facts)) throw new Error("learn: no JSON");
  const today = isoLocal(), clean = (s, n) => String(s || "").trim().slice(0, n);
  // what the user told Atlas stays until they say otherwise, even if the rewrite left it out
  const told = (notebook.facts || []).filter((f) => f.conf === "told" && !j.facts.some((n) => clean(n?.t, 200) === f.t));
  notebook = {
    ...notebook, updated: today,
    facts: [...told, ...j.facts.filter((f) => f?.t).slice(0, 16).map((f) => ({ t: clean(f.t, 200), ev: clean(f.ev, 200), conf: ["low", "medium", "high", "told"].includes(f.conf) ? f.conf : "low", since: /^\d{4}-\d{2}-\d{2}$/.test(f.since) ? f.since : today }))].slice(0, 24),
    bets: (Array.isArray(j.bets) ? j.bets : []).filter((b) => b?.t).slice(0, 3).map((b) => ({ t: clean(b.t, 200), due: /^\d{4}-\d{2}-\d{2}$/.test(b.due) ? b.due : daysAgo(-7), made: today })),
    graded: [...(notebook.graded || []), ...(Array.isArray(j.graded) ? j.graded : []).filter((g) => g?.t).map((g) => ({ t: clean(g.t, 200), hit: !!g.hit, result: clean(g.result, 200), at: today }))].slice(-12),
  };
  // follow-ups more than 3 days past their day have had their chance
  notebook.follow = (notebook.follow || []).filter((f) => f.due >= daysAgo(3));
  saveNotebook(); log("notebook updated", notebook.facts.length, "facts");
  await publishMemory("weekly");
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
    // a debrief for each lift that synced in the last 18 hours, once
    const done = new Set(state.debriefed || []);
    for (const s of (w.data?.sessions || []).filter((s) => s.kind === "lift" && s.endedAt && !done.has(s.id) && Date.now() - s.endedAt < 18 * 3600e3 && Date.now() - s.endedAt > 60e3)) {
      state.debriefed = [...(state.debriefed || []), s.id].slice(-40); saveState();
      await debrief(w, s).catch((e) => log("debrief failed", e.message));
    }
    // a chat that's been quiet for 2 hours gets remembered
    const lastAt = (w.thread || []).slice(-1)[0]?.at;
    if (lastAt && !(w.pending || []).length && String(lastAt) > (state.chatUpTo || "") && Date.now() - new Date(lastAt).getTime() > 2 * 3600e3) await summarizeChat(w).catch((e) => { state.chatUpTo = String(lastAt); saveState(); log("chat summary failed", e.message); });
    // the app shows what Atlas remembers; send it once a day so it's always in the app's latest notes
    if (state.memPub !== today && (notebook.updated || (notebook.facts || []).length)) await publishMemory("daily");
    // first time with the app's learned summary: start the notebook right away instead of waiting for Sunday
    if (!notebook.updated && w.data?.learn && state.learned !== today) { state.learned = today; saveState(); await learn(w).catch((e) => log("learn failed", e.message)); }
    if (now.getDay() === 0 && hr >= 19 && state.weekly !== today && w.data) {
      state.weekly = today; saveState();
      if (state.learned !== today) { state.learned = today; saveState(); await learn(w).catch((e) => log("learn failed", e.message)); }
      await insights(w, "week").catch((e) => log("weekly failed", e.message));
    }
  } catch (e) { log("tick failed", e.message); }
  busy = false;
}

log("Atlas worker started");
await tick();
setInterval(tick, 3000);
