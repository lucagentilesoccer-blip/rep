// Rep · views + interactions. Data/logic live in store.js and logic.js, the program in plan.js.
import { get, save, plan, defaultPlan, iso, parse, uid, daysBetween, replaceAll, wipe, mondayOf } from "./store.js";
import * as L from "./logic.js";
import { lineChart } from "./chart.js";

const VERSION = "1.0.0";
const $ = (s, r = document) => r.querySelector(s);
const app = $("#app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmtDate = (d, o = { weekday: "long", month: "short", day: "numeric" }) => parse(d).toLocaleDateString(undefined, o);
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, "0")}`;
const ICON = {
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`,
  chev: `<svg width="10" height="16" viewBox="0 0 10 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 2l6 6-6 6"/></svg>`,
  gear: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>`,
  x: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>`,
  back: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>`,
};

// ── router ───────────────────────────────────────────
let view = "today", arg = "";
function route() {
  [view, arg = ""] = (location.hash.slice(1) || "today").split("/");
  if (view === "workout" && !get().active) { location.hash = "today"; return; }
  document.body.classList.toggle("in-workout", view === "workout" || view === "routine");
  document.querySelectorAll("#tabs a").forEach((a) => a.setAttribute("aria-current", a.dataset.tab === view ? "page" : "false"));
  render(); scrollTo(0, 0); wake(view === "workout");
}
function render() {
  const fn = { today: Today, workout: Workout, routine: Routine, progress: Progress, coach: Coach, history: History, settings: Settings }[view] || Today;
  app.innerHTML = fn();
  after[view]?.();
}
const after = {};
addEventListener("hashchange", route);

// ── TODAY ────────────────────────────────────────────
function Today() {
  const P = plan(), date = iso(), day = L.dayPlan(date), cyc = L.cycleInfo(date), s = get().settings;
  const doneToday = get().sessions.filter((x) => x.date === date && x.kind === "lift");
  const act = get().active;
  let h = `<header class="top"><div><div class="eyebrow">${esc(fmtDate(date, { month: "long", day: "numeric" }))}</div><h1>${esc(fmtDate(date, { weekday: "long" }))}</h1></div>
    <a class="icon-btn" href="#settings" aria-label="Settings">${ICON.gear}</a></header>`;

  if (act) h += `<button class="hero" data-act="resume" style="width:100%;text-align:left;margin-bottom:10px"><div class="kicker">In progress · ${mmss((Date.now() - act.startedAt) / 1000)}</div><h2>${esc(act.title)}</h2><div class="muted">${act.ex.reduce((a, e) => a + e.sets.filter((x) => x.done).length, 0)} sets done. Tap to resume.</div></button>`;

  // cycle
  h += `<div class="card"><div class="row"><div class="grow"><h3>Week ${cyc.week} of ${cyc.of} · ${L.PHASE[cyc.phase].label}</h3><div class="muted small">${esc(L.PHASE[cyc.phase].note)}</div></div><span class="pill">Cycle ${cyc.round}</span></div>
    <div class="cycle" aria-hidden="true">${cyc.all.map((_, i) => `<i class="${i + 1 === cyc.week ? "now" : i + 1 < cyc.week ? "done" : ""}"></i>`).join("")}</div></div>`;

  // weekend games
  if (day.weekend) {
    h += `<div class="sec">How many games this weekend?</div><div class="seg" role="group">${[0, 1, 2].map((g) => `<button data-act="games" data-v="${g}" aria-pressed="${day.games === g}">${esc(P.weekend[g].label)}</button>`).join("")}</div>`;
    if (day.games != null) h += `<p class="muted small" style="margin:8px 4px 0">${esc(P.weekend[day.games].tip)}</p>`;
  }

  // main session
  h += `<div class="sec">${day.weekend ? "Today's session" : "After school"}<span></span></div>`;
  if (day.lift) {
    const S = P.sessions[day.lift];
    const done = doneToday.find((x) => x.key === day.lift);
    if (S?.kind === "lift") {
      const w = L.buildWorkout(day.lift, { date, full: s.fullDay });
      h += `<div class="hero"><div class="kicker">${done ? "Done today ✓" : esc(S.sub)}</div><h2>${esc(S.title)}</h2>${S.tip ? `<div class="muted small">${esc(S.tip)}</div>` : ""}
        <ul class="exlist">${w.ex.map((e) => `<li><span>${esc(e.name)}</span><span class="tnum">${e.sets.length} × ${esc(e.reps)}</span></li>`).join("")}</ul>
        ${w.notes.map(toneHTML).join("")}
        <div class="seg" role="group" style="margin:14px 0 10px"><button data-act="len" data-v="1" aria-pressed="${s.fullDay}">Full day</button><button data-act="len" data-v="0" aria-pressed="${!s.fullDay}">Short day</button></div>
        <button class="btn primary block" data-act="checkin" data-key="${day.lift}">${done ? "Log another" : "Start workout"}</button></div>`;
    } else if (S) h += routineItem(day.lift, date);
  } else if (day.weekend && day.games == null) {
    h += `<div class="card muted">Pick your games above to see today's session.</div>`;
  } else {
    h += `<div class="card"><h3>No lift today</h3><p class="muted" style="margin:4px 0 0">Rest your legs and eat a real snack around 3:30.</p></div>`;
  }

  if (day.night) h += `<div class="sec">Tonight</div><div class="card row"><span class="dot" style="background:var(--accent)"></span><div class="grow">${esc(day.night)}</div></div>`;

  h += `<div class="sec">Routines</div><div class="list">${day.am ? routineItem(day.am, date, "This morning") : ""}${routineItem("nightly", date, "Before bed")}</div>`;

  h += `<div class="sec">Any session</div><div class="list">${Object.entries(P.sessions).filter(([k]) => k !== day.lift && k !== day.am && k !== "nightly").map(([k, S]) =>
    `<button class="item" data-act="${S.kind === "lift" ? "checkin" : "open-routine"}" data-key="${k}"><span class="dot" style="${S.kind === "lift" ? "background:var(--ink)" : ""}"></span><span class="grow"><b style="font-weight:600">${esc(S.title)}</b><br><span class="muted small">${esc(S.sub || "")}</span></span><span class="chev">${ICON.chev}</span></button>`).join("")}</div>`;
  return h;
}
function routineItem(key, date, label) {
  const S = plan().sessions[key]; if (!S) return "";
  const t = (get().checks[`${date}:${key}`] || []).length, n = S.ex.length;
  return `<button class="item" data-act="open-routine" data-key="${key}"><span class="dot" style="${t >= n ? "background:var(--good)" : ""}"></span><span class="grow">${label ? `<span class="muted small">${esc(label)}</span><br>` : ""}<b style="font-weight:600">${esc(S.title)}</b></span><span class="muted small tnum">${t}/${n}</span><span class="chev">${ICON.chev}</span></button>`;
}
const toneHTML = (n) => `<div class="tone ${n.tone}" style="background:var(--card2);margin-top:8px"><span class="bar"></span><div><b>${esc(n.t)}</b><p>${esc(n.d)}</p></div></div>`;

// ── CHECK-IN sheet ───────────────────────────────────
let ci = null;
function openCheckin(key) {
  const last = get().checkins.filter((c) => c.date === iso()).pop();
  ci = { key, level: last?.level ?? 2, areas: last?.areas || [], flags: [] };
  sheet(checkinHTML());
}
function checkinHTML() {
  const P = plan(), S = P.sessions[ci.key], v = L.soreVerdict(ci.level);
  if (ci.flags.length) return `<div class="stop"><div class="sign">!</div><h2>Stop lifting today</h2><p class="muted">${esc(ci.flags.join(" · "))}</p><p>Tell a parent and your PT. Get checked the same day for dark urine, big swelling or weakness.</p>
    <button class="btn primary block" data-act="ci-go" data-v="recovery" style="margin-top:8px">Gentle recovery only</button><button class="btn ghost block" data-act="ci-flag-clear">I tapped a flag by mistake</button></div>`;
  return `<h2 style="text-align:center">How sore are you?</h2><p class="muted small" style="text-align:center;margin:4px 0 6px">Before ${esc(S.title)}</p>
    <div class="big-num" id="ciNum" style="color:var(--${v.tone})">${ci.level}</div>
    <input type="range" min="0" max="10" step="1" value="${ci.level}" data-act="ci-level" aria-label="Soreness 0 to 10"><div class="scale"><span>0 fresh</span><span>5</span><span>10 wrecked</span></div>
    <div class="sec">Where?</div><div class="chips">${["legs", "upper", "core"].map((a) => `<button class="chip" data-act="ci-area" data-v="${a}" aria-pressed="${ci.areas.includes(a)}">${a[0].toUpperCase() + a.slice(1)}</button>`).join("")}</div>
    <div id="ciDyn">${ciDyn()}</div>
    <details style="margin-top:16px"><summary class="muted small" style="min-height:44px;display:flex;align-items:center">Anything feel wrong? Red flags</summary><div class="list" style="margin-top:6px">${P.redFlags.map((f, i) => `<button class="item" data-act="ci-flag" data-v="${i}"><span class="grow">${esc(f)}</span></button>`).join("")}</div></details>`;
}
function ciDyn() {
  const S = plan().sessions[ci.key], v = L.soreVerdict(ci.level);
  return `<div class="tone ${v.tone}" style="margin-top:16px"><span class="bar"></span><div><b>${esc(v.t)}</b><p>${esc(v.d)}</p></div></div>
    <div style="display:grid;gap:8px;margin-top:14px">${v.tone === "warn"
      ? `<button class="btn primary block" data-act="ci-go" data-v="recovery">Do recovery instead</button><button class="btn block" data-act="ci-go" data-v="minimum">Minimum session anyway</button>`
      : `<button class="btn primary block" data-act="ci-go" data-v="${ci.key}">Start ${esc(S.title)}</button>${v.tone === "watch" && ci.key !== "minimum" ? `<button class="btn block" data-act="ci-go" data-v="minimum">20 min minimum session</button>` : ""}`}</div>`;
}
function startWorkout(key, c) {
  const date = iso(); const S = plan().sessions[key];
  get().checkins.push({ date, level: c.level, areas: c.areas, flags: c.flags });
  if (S.kind !== "lift") { save(); closeSheet(); location.hash = `routine/${key}`; return; }
  const w = L.buildWorkout(key, { date, level: c.level, areas: c.areas, full: get().settings.fullDay });
  get().active = { ...w, date, startedAt: Date.now(), soreness: c.level, areas: c.areas, full: get().settings.fullDay };
  save(); closeSheet(); location.hash = "workout";
}

// ── WORKOUT ──────────────────────────────────────────
function Workout() {
  const a = get().active;
  let h = `<div class="wbar"><button class="icon-btn" data-act="w-quit" aria-label="Discard workout">${ICON.x}</button><div class="grow"><div style="font-weight:650">${esc(a.title)}</div><div class="clock muted small" id="clock">${mmss((Date.now() - a.startedAt) / 1000)}</div></div><button class="btn primary" style="min-height:42px;padding:0 18px;font-size:16px" data-act="w-finish">Finish</button></div>`;
  if (a.tip) h += `<p class="muted small" style="margin:0 4px 10px">${esc(a.tip)}</p>`;
  h += a.notes.map((n) => toneHTML(n).replace("background:var(--card2);margin-top:8px", "margin-bottom:8px")).join("");
  h += a.ex.map((e, i) => exHTML(e, i)).join("");
  h += `<button class="btn primary block" data-act="w-finish" style="margin-top:8px">Finish workout</button><div style="height:90px"></div>`;
  return h;
}
function exHTML(e, i) {
  const all = e.sets.length && e.sets.every((s) => s.done);
  const prev = e.prev ? `<div class="prev">Last ${esc(fmtDate(e.prev.date, { month: "short", day: "numeric" }))}: ${e.prev.sets.map((s) => `${s.w || "BW"}×${s.r}`).join(", ")}${e.target ? ` · Try <b>${e.target} lb</b>` : ""}</div>${e.why ? `<div class="cue">${esc(e.why)}</div>` : ""}` : "";
  const rows = e.sets.map((s, j) => e.log === false
    ? `<div class="set simple ${s.done ? "done" : ""}" data-i="${i}" data-j="${j}"><span class="n">${j + 1}</span><span class="lbl">${esc(e.reps)}</span><button class="tick" data-act="tick" aria-label="Set ${j + 1} done">${ICON.check}</button></div>`
    : `<div class="set ${s.done ? "done" : ""}" data-i="${i}" data-j="${j}"><span class="n">${j + 1}</span><input inputmode="decimal" placeholder="${esc(s.ghost ? s.ghost.split("×")[0] : "lb")}" value="${esc(s.w)}" data-f="w" aria-label="Set ${j + 1} weight"><span class="x">×</span><input inputmode="numeric" placeholder="${esc(s.ghost ? s.ghost.split("×")[1] : L.topRep(e.reps) || "reps")}" value="${esc(s.r)}" data-f="r" aria-label="Set ${j + 1} reps"><button class="tick" data-act="tick" aria-label="Set ${j + 1} done">${ICON.check}</button></div>`).join("");
  return `<section class="ex ${all ? "complete" : ""}" id="ex${i}"><div class="ex-head"><div><h3>${esc(e.name)}</h3><div class="rx tnum">${e.sets.length} × ${esc(e.reps)}${e.rir ? ` · ${esc(e.rir)} in reserve` : ""}${e.rest ? ` · ${mmss(e.rest)} rest` : ""}</div></div></div>
    ${e.note ? `<div class="cue">${esc(e.note)}</div>` : ""}${prev}<div class="sets">${rows}</div>
    <div class="ex-foot"><button data-act="set-add" data-i="${i}">+ Set</button>${e.sets.length > 1 ? `<button data-act="set-del" data-i="${i}">− Set</button>` : ""}</div></section>`;
}
after.workout = () => {
  clearInterval(clockT);
  clockT = setInterval(() => { const c = $("#clock"); if (!c || !get().active) return clearInterval(clockT); c.textContent = mmss((Date.now() - get().active.startedAt) / 1000); }, 1000);
};
let clockT;
function tick(el) {
  const row = el.closest(".set"), i = +row.dataset.i, j = +row.dataset.j, a = get().active, e = a.ex[i], s = e.sets[j];
  s.done = !s.done;
  if (s.done && e.log !== false) {
    const [wIn, rIn] = row.querySelectorAll("input");
    if (s.w === "" || s.w == null) { s.w = wIn.placeholder === "lb" ? 0 : +wIn.placeholder || 0; wIn.value = s.w || ""; }
    if (s.r === "" || s.r == null) { s.r = +rIn.placeholder || 0; rIn.value = s.r || ""; }
    // carry weight forward to the next empty set
    const nx = e.sets[j + 1]; if (nx && !nx.done && (nx.w === "" || nx.w == null)) { nx.w = s.w; const ni = row.nextElementSibling?.querySelector("input"); if (ni) ni.value = s.w || ""; }
  }
  row.classList.toggle("done", s.done);
  $(`#ex${i}`).classList.toggle("complete", e.sets.every((x) => x.done));
  save();
  if (s.done) {
    const lastSet = i === a.ex.length - 1 && e.sets.every((x) => x.done);
    if (e.rest && !lastSet) startRest(e.rest, e.sets.every((x) => x.done) ? `Next: ${a.ex[i + 1]?.name || "done"}` : `${e.name} · set ${j + 2}`);
    if (e.sets.every((x) => x.done)) setTimeout(() => $(`#ex${i + 1}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 350);
  } else stopRest();
}
app.addEventListener("input", (ev) => {
  const t = ev.target;
  if (t.dataset.f && view === "workout") {
    const row = t.closest(".set"); const s = get().active.ex[+row.dataset.i].sets[+row.dataset.j];
    s[t.dataset.f] = t.value === "" ? "" : +t.value; saveSoon();
  }
});
let saveT; const saveSoon = () => { clearTimeout(saveT); saveT = setTimeout(save, 300); };

function finishSheet() {
  const a = get().active;
  const done = a.ex.flatMap((e) => e.sets.filter((s) => s.done).map((s) => ({ ...s, e })));
  const vol = done.reduce((t, s) => t + (+s.w || 0) * (+s.r || 0), 0);
  const prs = a.ex.filter((e) => e.log !== false).map((e) => {
    const best = Math.max(0, ...e.sets.filter((s) => s.done && s.w > 0).map((s) => L.e1rm(+s.w, +s.r)));
    const hist = L.exerciseHistory(e.id); const prior = hist.length ? Math.max(...hist.map((h) => h.e1rm)) : null;
    return prior != null && best > prior ? e.name : null;
  }).filter(Boolean);
  sheet(`<h2>Nice work.</h2><div class="tiles" style="margin-top:14px"><div class="tile"><div class="v">${done.length}</div><div class="k">sets</div></div><div class="tile"><div class="v">${mmss((Date.now() - a.startedAt) / 1000)}</div><div class="k">time</div></div><div class="tile"><div class="v">${vol >= 1000 ? (vol / 1000).toFixed(1) + "k" : vol}</div><div class="k">lb moved</div></div></div>
    ${prs.length ? `<div class="tone good" style="margin-top:12px"><span class="bar"></span><div><b>New PR${prs.length > 1 ? "s" : ""}</b><p>${esc(prs.join(", "))}</p></div></div>` : ""}
    <div class="sec">Notes</div><textarea class="ask" id="fNotes" placeholder="How did it feel? Anything pinch?"></textarea>
    <div style="display:grid;gap:8px;margin-top:14px"><button class="btn primary block" data-act="w-save" ${done.length ? "" : "disabled style='opacity:.4'"}>Save workout</button><button class="btn block" data-act="close">Keep going</button></div>`);
}
function saveWorkout() {
  const a = get().active;
  get().sessions.push({ id: uid(), date: a.date, key: a.key, kind: "lift", title: a.title, full: a.full, soreness: a.soreness, areas: a.areas, startedAt: a.startedAt, endedAt: Date.now(), notes: $("#fNotes")?.value || "",
    ex: a.ex.map((e) => ({ id: e.id, name: e.name, group: e.group, log: e.log !== false, reps: e.reps, sets: e.sets.map((s) => ({ w: +s.w || 0, r: +s.r || 0, done: !!s.done })) })) });
  get().active = null; save(); stopRest(); closeSheet(); toast("Workout saved"); location.hash = "today";
}

// ── REST TIMER ───────────────────────────────────────
const rest = { end: 0, total: 0, fired: false, t: null };
function startRest(sec, label) {
  unlockAudio();
  Object.assign(rest, { end: Date.now() + sec * 1000, total: sec, fired: false });
  $("#restLab").textContent = label; $("#rest").classList.add("on"); $("#rest").classList.remove("go");
  clearInterval(rest.t); rest.t = setInterval(restTick, 200); restTick();
}
function restTick() {
  const left = (rest.end - Date.now()) / 1000;
  $("#restT").textContent = left > 0 ? mmss(Math.ceil(left)) : "Go";
  $("#restRing").style.width = `${Math.max(0, Math.min(100, (1 - left / rest.total) * 100))}%`;
  if (left <= 0 && !rest.fired) {
    rest.fired = true; $("#rest").classList.add("go"); beep(); navigator.vibrate?.([200, 100, 200]);
    setTimeout(() => { if (rest.fired) stopRest(); }, 8000);
  }
}
function stopRest() { clearInterval(rest.t); $("#rest").classList.remove("on", "go"); rest.fired = false; }
let actx;
function unlockAudio() { try { actx ||= new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === "suspended") actx.resume(); } catch {} }
function beep() {
  if (!get().settings.sound || !actx) return;
  [0, 0.22, 0.44].forEach((t, i) => { const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = i === 2 ? 1320 : 880; o.connect(g); g.connect(actx.destination); const s = actx.currentTime + t; g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(0.35, s + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.18); o.start(s); o.stop(s + 0.2); });
}

// ── screen wake lock (keeps the phone awake mid-workout) ──
let lock = null;
async function wake(on) {
  try {
    if (on && get().settings.wake && "wakeLock" in navigator && !lock) { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => (lock = null)); }
    if (!on && lock) { await lock.release(); lock = null; }
  } catch {}
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { wake(view === "workout"); if (rest.end && $("#rest").classList.contains("on")) restTick(); } });

// ── ROUTINE (checklists) ─────────────────────────────
function Routine() {
  const S = plan().sessions[arg]; if (!S) return `<div class="empty">Routine not found.</div>`;
  const k = `${iso()}:${arg}`, ticks = get().checks[k] || [];
  return `<header class="top"><div class="row" style="align-items:flex-end"><button class="icon-btn" data-act="back" aria-label="Back">${ICON.back}</button><div><div class="eyebrow">${esc(S.sub || "")}</div><h1>${esc(S.title)}</h1></div></div><span class="pill tnum">${ticks.length}/${S.ex.length}</span></header>
    ${S.tip ? `<p class="muted" style="margin:-6px 4px 14px">${esc(S.tip)}</p>` : ""}
    <div class="list">${S.ex.map((e) => `<div class="check" role="checkbox" tabindex="0" aria-checked="${ticks.includes(e.id)}" data-act="rtick" data-id="${esc(e.id)}"><span class="box">${ICON.check}</span><span class="grow"><span class="nm">${esc(e.name)}</span><br><span class="rp">${esc(e.reps || "")}</span></span>${e.secs ? `<button class="timer-btn" data-act="hold" data-v="${e.secs}" data-n="${esc(e.name)}">${mmss(e.secs)} timer</button>` : ""}</div>`).join("")}</div>
    <button class="btn block" data-act="back" style="margin-top:16px">Done</button>`;
}

// ── PROGRESS ─────────────────────────────────────────
let pickEx = null;
function Progress() {
  const date = iso(), cyc = L.cycleInfo(date), exs = L.loggedExercises();
  if (!pickEx || !exs.some((e) => e.id === pickEx)) pickEx = exs[0]?.id;
  let h = `<header class="top"><div><div class="eyebrow">Cycle ${cyc.round} · week ${cyc.week}</div><h1>Progress</h1></div></header>
    <div class="tiles"><div class="tile"><div class="v tnum">${L.weekCount(date)}<span class="muted" style="font-size:18px">/${L.plannedLiftsPerWeek()}</span></div><div class="k">lifts this week</div></div><div class="tile"><div class="v tnum">${L.streak(date)}</div><div class="k">week streak</div></div><div class="tile"><div class="v tnum">${L.lifts().length}</div><div class="k">total lifts</div></div></div>`;

  h += `<div class="sec">Strength</div><div class="card">`;
  if (!exs.length) h += `<div class="empty" style="padding:20px 0">Log a lift with weights to see your strength climb.</div>`;
  else {
    const hist = L.exerciseHistory(pickEx).slice(-16), last = hist[hist.length - 1], first = hist[0];
    h += `<div class="hscroll">${exs.map((e) => `<button class="chip" data-act="pick-ex" data-v="${esc(e.id)}" aria-pressed="${e.id === pickEx}">${esc(e.name)}</button>`).join("")}</div>
      <div class="row" style="margin-top:14px;align-items:flex-end"><div class="grow"><div class="muted small">Estimated max</div><div style="font:700 34px/1 var(--display);letter-spacing:-.02em" class="tnum">${last.e1rm} <span class="muted" style="font-size:17px">lb</span></div></div>${hist.length > 1 ? `<span class="pill ${last.e1rm >= first.e1rm ? "accent" : ""}">${last.e1rm >= first.e1rm ? "+" : ""}${last.e1rm - first.e1rm} lb</span>` : ""}</div>
      <div class="fig" id="figEx"></div>
      <table class="mini" style="margin-top:6px">${hist.slice(-5).reverse().map((x) => `<tr><td>${esc(fmtDate(x.date, { month: "short", day: "numeric" }))}</td><td class="muted">${x.sets.map((s) => `${s.w}×${s.r}`).join(" · ")}</td><td>${x.e1rm}</td></tr>`).join("")}</table>`;
  }
  h += `</div>`;

  const ck = get().checkins.slice(-20);
  h += `<div class="sec">Soreness check-ins</div><div class="card">${ck.length ? `<div class="fig" id="figSore" style="height:150px"></div>` : `<div class="empty" style="padding:20px 0">Your 0-10 ratings show up here.</div>`}</div>`;

  const v = L.setsByGroup(7, date), T = plan().rules.weeklySetTarget;
  h += `<div class="sec">Hard sets, last 7 days</div><div class="card vol">${["legs", "upper", "core"].map((g) => { const [lo, hi] = T[g]; const top = hi * 1.4; return `<div><div class="row"><b class="grow" style="font-weight:600">${g[0].toUpperCase() + g.slice(1)}</b><span class="tnum">${v[g]} <span class="muted small">/ ${lo}-${hi}</span></span></div><div class="track"><div class="band" style="left:${(lo / top) * 100}%;width:${((hi - lo) / top) * 100}%"></div><div class="fill" style="width:${Math.min(100, (v[g] / top) * 100)}%"></div></div></div>`; }).join("")}<div class="muted small">Green band = target range. With soccer on top, the low end is plenty.</div></div>`;

  // 12-week heat
  const start = mondayOf(parse(date)); start.setDate(start.getDate() - 77);
  const liftDays = new Set(L.lifts().map((s) => s.date)), chk = get().checks;
  const routineDays = new Set(Object.entries(chk).filter(([, v]) => v.length).map(([k]) => k.split(":")[0]));
  let cols = "";
  for (let w = 0; w < 12; w++) { let c = ""; for (let d = 0; d < 7; d++) { const x = new Date(start); x.setDate(x.getDate() + w * 7 + d); const k = iso(x); c += `<i class="${liftDays.has(k) ? "l" : routineDays.has(k) ? "r" : ""} ${k > date ? "f" : ""}" title="${k}"></i>`; } cols += `<div class="wk">${c}</div>`; }
  h += `<div class="sec">Last 12 weeks</div><div class="card"><div class="heat">${cols}</div><div class="row small muted" style="margin-top:10px;gap:16px"><span class="row" style="gap:6px"><i style="width:10px;height:10px;border-radius:3px;background:var(--accent)"></i>Lift</span><span class="row" style="gap:6px"><i style="width:10px;height:10px;border-radius:3px;background:color-mix(in srgb,var(--accent) 30%,var(--card2))"></i>Routine</span></div></div>`;
  return h;
}
after.progress = () => {
  const fe = $("#figEx"); if (fe && pickEx) lineChart(fe, L.exerciseHistory(pickEx).slice(-16).map((x) => ({ y: x.e1rm, label: fmtDate(x.date, { month: "numeric", day: "numeric" }) })));
  const fs = $("#figSore"); if (fs) lineChart(fs, get().checkins.slice(-20).map((c) => ({ y: c.level, label: fmtDate(c.date, { month: "numeric", day: "numeric" }) })), { min: 0, max: 10, color: "var(--watch)" });
};

// ── COACH ────────────────────────────────────────────
const PRESETS = ["Review my last 4 weeks", "What should I change next week?", "Something feels off. What should I swap?", "Am I recovering well enough?", "Make my next leg day better"];
let askQ = "";
function Coach() {
  const ins = L.insights(iso());
  return `<header class="top"><div><div class="eyebrow">Reads your logs on this phone</div><h1>Coach</h1></div></header>
    ${get().settings.about ? "" : `<a class="tone info" href="#settings" style="text-decoration:none;color:inherit;margin-bottom:8px"><span class="bar"></span><div><b>Add "About me" in Settings</b><p>Your injuries, goals and PT rules, so Claude's answers fit you. It stays on this phone.</p></div></a>`}
    ${ins.map((n) => `<div class="tone ${n.tone}"><span class="bar"></span><div><b>${esc(n.t)}</b><p>${esc(n.d)}</p></div></div>`).join("")}
    <div class="sec">Ask Claude</div>
    <div class="hscroll">${PRESETS.map((p) => `<button class="chip" data-act="preset" data-v="${esc(p)}" aria-pressed="${askQ === p}">${esc(p)}</button>`).join("")}</div>
    <textarea class="ask" id="askQ" placeholder="Or ask anything: 'my left hip feels tight after squats'" style="margin-top:10px">${esc(askQ)}</textarea>
    <button class="btn primary block" data-act="ask" style="margin-top:10px">Ask Claude</button>
    <button class="btn ghost block" data-act="ask-copy">Copy for Claude only</button>
    <p class="muted small" style="margin:6px 4px">Sends your plan, last 4 weeks of lifts, soreness check-ins and what the coach noticed to the Claude app, using your Claude plan. Nothing leaves your phone until you tap.</p>`;
}

// ── HISTORY ──────────────────────────────────────────
function History() {
  const L2 = [...get().sessions].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.startedAt - a.startedAt));
  let h = `<header class="top"><div><div class="eyebrow">${L2.length} workouts</div><h1>History</h1></div></header>`;
  if (!L2.length) return h + `<div class="card empty">Finished workouts land here.</div>`;
  const groups = {};
  for (const s of L2) (groups[iso(mondayOf(parse(s.date)))] ||= []).push(s);
  for (const [wk, list] of Object.entries(groups)) {
    h += `<div class="sec">Week of ${esc(fmtDate(wk, { month: "short", day: "numeric" }))}</div><div class="list">${list.map((s) => {
      const n = s.ex.reduce((t, e) => t + e.sets.filter((x) => x.done).length, 0);
      return `<button class="item" data-act="hist" data-id="${s.id}"><span class="grow"><b style="font-weight:600">${esc(s.title)}</b><br><span class="muted small">${esc(fmtDate(s.date, { weekday: "short", month: "short", day: "numeric" }))} · ${n} sets${s.endedAt ? ` · ${Math.round((s.endedAt - s.startedAt) / 60000)} min` : ""}${s.soreness != null ? ` · sore ${s.soreness}` : ""}</span></span><span class="chev">${ICON.chev}</span></button>`;
    }).join("")}</div>`;
  }
  return h;
}
function histSheet(id) {
  const s = get().sessions.find((x) => x.id === id); if (!s) return;
  sheet(`<div class="eyebrow">${esc(fmtDate(s.date))}</div><h2 style="margin-bottom:12px">${esc(s.title)}</h2>
    <div class="card">${s.ex.filter((e) => e.sets.some((x) => x.done)).map((e) => `<div style="padding:8px 0;border-top:1px solid var(--line)"><b style="font-weight:600">${esc(e.name)}</b><div class="muted small tnum">${e.sets.filter((x) => x.done).map((x) => (e.log ? `${x.w || "BW"}×${x.r}` : "✓")).join(" · ")}</div></div>`).join("")}</div>
    ${s.notes ? `<p class="muted" style="margin:12px 4px">${esc(s.notes)}</p>` : ""}
    <div style="display:grid;gap:8px;margin-top:14px"><button class="btn block" data-act="close">Close</button><button class="btn ghost danger block" data-act="hist-del" data-id="${s.id}">Delete workout</button></div>`);
}

// ── SETTINGS ─────────────────────────────────────────
function Settings() {
  const s = get().settings, edited = !!get().planOverride;
  const sw = (k, label) => `<div class="field"><span>${label}</span><button class="switch" role="switch" aria-checked="${!!s[k]}" data-act="toggle" data-v="${k}" aria-label="${label}"></button></div>`;
  return `<header class="top"><div class="row" style="align-items:flex-end"><button class="icon-btn" data-act="back" aria-label="Back">${ICON.back}</button><h1>Settings</h1></div></header>
    <div class="sec">Cycle</div><div class="list"><div class="field"><span>Week 1 started</span><input type="date" value="${s.cycleStart}" data-act="cycle-date"></div><button class="item" data-act="cycle-now"><span class="grow" style="color:var(--accent);font-weight:600">Start a new cycle this week</span></button></div>
    <div class="sec">About me</div><textarea class="ask" data-act="about" placeholder="Age, sports, goals, injuries, PT rules, equipment. Shared with Claude only when you tap Ask Claude.">${esc(s.about)}</textarea>
    <p class="muted small" style="margin:6px 4px">Saved on this phone only, never in the app's code.</p>
    <div class="sec">Workout</div><div class="list">${sw("sound", "Rest timer sound")}${sw("wake", "Keep screen awake")}</div>
    <p class="muted small" style="margin:6px 4px">iPhone doesn't allow web apps to vibrate, so the timer beeps and flashes orange.</p>
    <div class="sec">Plan</div><div class="list"><button class="item" data-act="plan-edit"><span class="grow">Edit plan</span><span class="muted small">${edited ? "Edited" : "Default"}</span><span class="chev">${ICON.chev}</span></button>${edited ? `<button class="item" data-act="plan-reset"><span class="grow" style="color:var(--warn)">Go back to the default plan</span></button>` : ""}</div>
    <div class="sec">Your data</div><div class="list"><button class="item" data-act="export"><span class="grow">Export backup</span><span class="chev">${ICON.chev}</span></button><label class="item" style="cursor:pointer"><span class="grow">Import backup</span><input type="file" accept="application/json,.json" data-act="import" hidden><span class="chev">${ICON.chev}</span></label><button class="item" data-act="wipe"><span class="grow" style="color:var(--warn)">Erase everything</span></button></div>
    <p class="muted small" style="margin:6px 4px">Everything is saved on this phone only. Export a backup now and then.</p>
    <p class="muted small" style="text-align:center;margin-top:24px">Rep ${VERSION}</p>`;
}
function planSheet() {
  sheet(`<h2>Edit plan</h2><p class="muted small" style="margin:4px 0 10px">Change sets, reps, rest, exercises or the week. Keep each exercise's <b>id</b> the same so your history stays linked.</p>
    <textarea class="code" id="planTxt" spellcheck="false">${esc(JSON.stringify(plan(), null, 2))}</textarea>
    <div style="display:grid;gap:8px;margin-top:12px"><button class="btn primary block" data-act="plan-save">Save plan</button><button class="btn block" data-act="close">Cancel</button></div>`);
}
async function exportData() {
  const blob = new Blob([JSON.stringify({ app: "rep", version: VERSION, exported: new Date().toISOString(), data: get() }, null, 1)], { type: "application/json" });
  const name = `rep-backup-${iso()}.json`;
  const file = new File([blob], name, { type: "application/json" });
  try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: "Rep backup" }); return; } } catch (e) { if (e.name === "AbortError") return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ── sheets, confirm, toast ───────────────────────────
function sheet(html) {
  closeSheet();
  const s = document.createElement("div"); s.className = "scrim"; s.id = "scrim";
  s.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div><div id="sheetBody">${html}</div></div>`;
  s.addEventListener("click", (e) => { if (e.target === s) closeSheet(); });
  document.body.appendChild(s);
}
function closeSheet() { $("#scrim")?.remove(); }
function confirmSheet(title, body, ok, fn, danger = true) {
  sheet(`<h2>${esc(title)}</h2><p class="muted">${esc(body)}</p><div style="display:grid;gap:8px;margin-top:8px"><button class="btn block ${danger ? "danger" : "primary"}" id="okBtn">${esc(ok)}</button><button class="btn ghost block" data-act="close">Cancel</button></div>`);
  $("#okBtn").onclick = () => { closeSheet(); fn(); };
}
let toastT;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 2200); }

function holdTimer(sec, name) { startRest(sec, name); }

async function askClaude(copyOnly) {
  const q = ($("#askQ")?.value || "").trim() || askQ || PRESETS[0];
  const prompt = L.claudePrompt(q);
  try { await navigator.clipboard.writeText(prompt); } catch {}
  if (copyOnly) return toast("Copied. Paste it into Claude.");
  const url = prompt.length < 7000 ? `https://claude.ai/new?q=${encodeURIComponent(prompt)}` : "https://claude.ai/new";
  toast(prompt.length < 7000 ? "Opening Claude…" : "Copied. Paste it into Claude.");
  const a = document.createElement("a"); a.href = url; a.target = "_blank"; a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove();
}

// ── one click handler for everything ─────────────────
document.addEventListener("click", (ev) => {
  const el = ev.target.closest("[data-act]"); if (!el) return;
  const act = el.dataset.act, v = el.dataset.v, D = get(), date = iso();
  unlockAudio();
  switch (act) {
    case "resume": location.hash = "workout"; break;
    case "games": D.settings.games[L.weekendKey(date)] = +v; save(); render(); break;
    case "len": D.settings.fullDay = v === "1"; save(); render(); break;
    case "checkin": if (D.active) { confirmSheet("Workout in progress", "Finish or discard it before starting another.", "Go to workout", () => (location.hash = "workout"), false); break; } openCheckin(el.dataset.key); break;
    case "open-routine": location.hash = `routine/${el.dataset.key}`; break;
    case "ci-area": ci.areas = ci.areas.includes(v) ? ci.areas.filter((a) => a !== v) : [...ci.areas, v]; $("#sheetBody").innerHTML = checkinHTML(); break;
    case "ci-flag": ci.flags = [...new Set([...ci.flags, plan().redFlags[+v]])]; $("#sheetBody").innerHTML = checkinHTML(); break;
    case "ci-flag-clear": ci.flags = []; $("#sheetBody").innerHTML = checkinHTML(); break;
    case "ci-go": startWorkout(v, ci); break;
    case "tick": tick(el); break;
    case "set-add": { const e = D.active.ex[+el.dataset.i]; const last = e.sets[e.sets.length - 1]; e.sets.push({ w: last?.w ?? "", r: "", done: false, ghost: last?.ghost || "" }); save(); keepScroll(render); break; }
    case "set-del": { const e = D.active.ex[+el.dataset.i]; e.sets.pop(); save(); keepScroll(render); break; }
    case "w-finish": finishSheet(); break;
    case "w-save": saveWorkout(); break;
    case "w-quit": confirmSheet("Discard this workout?", "Nothing from this session will be saved.", "Discard", () => { D.active = null; save(); stopRest(); location.hash = "today"; }); break;
    case "rest-adj": rest.end += +v * 1000; rest.total = Math.max(1, rest.total + +v); rest.fired = false; $("#rest").classList.remove("go"); restTick(); break;
    case "rest-skip": stopRest(); break;
    case "rtick": {
      if (ev.target.closest(".timer-btn")) break;
      const k = `${date}:${arg}`, list = new Set(D.checks[k] || []), id = el.dataset.id;
      list.has(id) ? list.delete(id) : list.add(id); D.checks[k] = [...list]; save();
      el.setAttribute("aria-checked", list.has(id)); const n = plan().sessions[arg].ex.length;
      $(".top .pill").textContent = `${list.size}/${n}`; if (list.size === n) toast("Routine done ✓"); break;
    }
    case "hold": holdTimer(+v, el.dataset.n); break;
    case "back": history.length > 1 ? history.back() : (location.hash = "today"); break;
    case "pick-ex": pickEx = v; keepScroll(render); break;
    case "preset": askQ = v; keepScroll(render); break;
    case "ask": askClaude(false); break;
    case "ask-copy": askClaude(true); break;
    case "hist": histSheet(el.dataset.id); break;
    case "hist-del": confirmSheet("Delete this workout?", "This can't be undone.", "Delete", () => { D.sessions = D.sessions.filter((s) => s.id !== el.dataset.id); save(); render(); toast("Deleted"); }); break;
    case "toggle": D.settings[v] = !D.settings[v]; save(); keepScroll(render); break;
    case "cycle-now": D.settings.cycleStart = iso(mondayOf(new Date())); save(); render(); toast("New cycle starts this week"); break;
    case "plan-edit": planSheet(); break;
    case "plan-save": try { const p = JSON.parse($("#planTxt").value); if (!p.sessions || !p.week || !p.cycle || !p.rules) throw new Error("Missing sessions, week, cycle or rules"); D.planOverride = p; save(); closeSheet(); render(); toast("Plan saved"); } catch (e) { toast(`Not saved: ${e.message}`); } break;
    case "plan-reset": confirmSheet("Use the default plan?", "Your edited plan will be replaced by the one in the app's code.", "Reset plan", () => { D.planOverride = null; save(); render(); }); break;
    case "export": exportData(); break;
    case "wipe": confirmSheet("Erase everything?", "All workouts, check-ins and settings on this phone will be deleted. Export a backup first.", "Erase", () => { wipe(); render(); toast("Erased"); }); break;
    case "close": closeSheet(); break;
  }
});
app.addEventListener("change", async (ev) => {
  const t = ev.target, D = get();
  if (t.dataset.act === "cycle-date" && t.value) { D.settings.cycleStart = t.value; save(); toast("Cycle date saved"); }
  if (t.dataset.act === "import" && t.files[0]) {
    try { const j = JSON.parse(await t.files[0].text()); const d = j.data || j; if (!Array.isArray(d.sessions)) throw 0; replaceAll(d); render(); toast(`Imported ${d.sessions.length} workouts`); } catch { toast("That file isn't a Rep backup"); }
  }
});
document.addEventListener("input", (ev) => {
  if (ev.target.dataset.act === "ci-level") { ci.level = +ev.target.value; const n = $("#ciNum"); n.textContent = ci.level; n.style.color = `var(--${L.soreVerdict(ci.level).tone})`; $("#ciDyn").innerHTML = ciDyn(); }
  if (ev.target.id === "askQ") askQ = ev.target.value;
  if (ev.target.dataset.act === "about") { get().settings.about = ev.target.value; saveSoon(); }
});
document.addEventListener("keydown", (ev) => { if ((ev.key === " " || ev.key === "Enter") && ev.target.dataset?.act === "rtick") { ev.preventDefault(); ev.target.click(); } });
function keepScroll(fn) { const y = scrollY; fn(); scrollTo(0, y); }

// refresh "Today" when the day rolls over or the app comes back
let lastDay = iso();
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && iso() !== lastDay) { lastDay = iso(); if (view !== "workout") render(); } });

route();
