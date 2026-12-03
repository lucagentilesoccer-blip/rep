// Rep · screens + interactions. Program: plan.js · storage: store.js · training logic: logic.js · body/health: body.js
import { get, save, plan, iso, parse, uid, replaceAll, wipe, mondayOf } from "./store.js";
import * as L from "./logic.js";
import * as B from "./body.js";
import { lineChart } from "./chart.js";

const VERSION = "2.0.0";
const $ = (s, r = document) => r.querySelector(s);
const app = $("#app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = (d, o = { weekday: "long", month: "short", day: "numeric" }) => parse(d).toLocaleDateString(undefined, o);
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, "0")}`;
const TONE = { ready: "var(--ready)", steady: "var(--steady)", low: "var(--low)" };
const GLOW = { ready: "rgba(62,230,160,.12)", steady: "rgba(255,181,71,.12)", low: "rgba(255,90,95,.12)" };
const I = {
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`,
  chev: `<svg width="9" height="15" viewBox="0 0 10 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 2l6 6-6 6"/></svg>`,
  gear: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/></svg>`,
  x: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>`,
  back: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>`,
};

// ── router ───────────────────────────────────────────
let view = "today", arg = "";
const FULLSCREEN = ["workout", "routine", "settings", "history"];
function route() {
  [view, arg = ""] = (location.hash.slice(1) || "today").split("/");
  if (view === "workout" && !get().active) { location.hash = "today"; return; }
  document.body.classList.toggle("in-workout", FULLSCREEN.includes(view));
  document.querySelectorAll("#tabs a").forEach((a) => a.setAttribute("aria-current", a.dataset.tab === view ? "page" : "false"));
  render(); scrollTo(0, 0); wake(view === "workout");
}
const VIEWS = {};
const after = {};
function render() { app.innerHTML = (VIEWS[view] || VIEWS.today)(); after[view]?.(); }
addEventListener("hashchange", route);

// ── TODAY ────────────────────────────────────────────
VIEWS.today = () => {
  const P = plan(), date = iso(), day = L.dayPlan(date), cyc = L.cycleInfo(date), s = get().settings;
  const r = B.readiness(date), h = B.healthOn(date) || {}, ck = get().checkins.filter((c) => c.date === date).pop();
  let x = `<div class="flood" style="--glow:${r ? GLOW[r.key] : "transparent"}"></div>
    <header class="top"><div><div class="date">${esc(fmt(date, { month: "long", day: "numeric" }))}</div><h1>${esc(fmt(date, { weekday: "long" }))}</h1></div><a class="round" href="#settings" aria-label="Settings">${I.gear}</a></header>`;
  const act = get().active;
  if (act) x += `<button class="r" data-act="resume" style="border-top:1px solid var(--line)"><span class="pip lift"></span><span class="grow"><span class="t">${esc(act.title)} in progress</span><br><span class="s">${act.ex.reduce((a, e) => a + e.sets.filter((q) => q.done).length, 0)} sets done. Tap to jump back in.</span></span><span class="chev">${I.chev}</span></button>`;

  // readiness ring: the one bold thing
  x += `<button class="ready-hero" data-act="${r ? "ready-detail" : "checkin-only"}">${ring(r)}
    ${r ? `<div class="band" style="--tone:${TONE[r.key]}">${esc(r.t)}</div><p class="band-d">${esc(r.d)}${r.partial ? " Add sleep and your Watch data for a sharper score." : ""}</p>` : `<div class="band" style="--tone:var(--chalk)">How are you today?</div><p class="band-d">Rate your soreness and sleep to get today's readiness.</p>`}</button>
    <div class="vitals">
      <button data-act="health-edit"><b>${h.sleep ? B.hm(h.sleep) : "—"}</b><span>Sleep</span></button>
      <button data-act="health-edit"><b>${h.hrv ? Math.round(h.hrv) : "—"}</b><span>HRV</span></button>
      <button data-act="health-edit"><b>${h.rhr ? Math.round(h.rhr) : "—"}</b><span>Resting HR</span></button>
      <button data-act="checkin-only"><b>${ck ? ck.level : "—"}</b><span>Soreness</span></button>
    </div>`;

  // weekend games
  if (day.weekend) x += `<div class="sec">Games this weekend</div><div class="seg" role="group">${[0, 1, 2].map((g) => `<button data-act="games" data-v="${g}" aria-pressed="${day.games === g}">${esc(P.weekend[g].label)}</button>`).join("")}</div>`;

  // session
  x += `<div class="sec">${day.weekend ? "Today" : "After school"}<span class="tiny">${esc(L.PHASE[cyc.phase].label)} week, ${cyc.week} of ${cyc.of}</span></div>`;
  const S = day.lift ? P.sessions[day.lift] : null;
  if (S?.kind === "lift") {
    const done = get().sessions.some((q) => q.date === date && q.key === day.lift);
    const w = L.buildWorkout(day.lift, { date, full: s.fullDay, ready: r?.score });
    x += `<div class="session">${done ? `<span class="done-stamp">Done</span>` : ""}<div class="kick">${esc(S.sub)}</div><h2>${esc(S.title)}</h2>${S.tip ? `<p class="tip">${esc(S.tip)}</p>` : ""}
      <ul class="exrows">${w.ex.map((e) => `<li><span>${esc(e.name)}</span><span>${e.sets.length} × ${esc(e.reps)}</span></li>`).join("")}</ul>
      ${w.notes.length ? `<div class="notes-in-panel">${w.notes.map(noteHTML).join("")}</div>` : ""}
      <div class="seg" role="group" style="margin:14px 0 12px"><button data-act="len" data-v="1" aria-pressed="${s.fullDay}">Full day</button><button data-act="len" data-v="0" aria-pressed="${!s.fullDay}">Short day</button></div>
      <button class="btn go block" data-act="checkin" data-key="${day.lift}">${done ? "Log another session" : "Start workout"}</button></div>`;
  } else if (S) x += `<div class="rows">${routineRow(day.lift, date)}</div>`;
  else if (day.weekend && day.games == null) x += `<p class="muted">Pick your games above to see today's session.</p>`;
  else x += `<div class="session"><h2>Rest day</h2><p class="tip">No lift. Rest your legs and eat a real snack around 3:30.</p></div>`;

  // tonight + routines
  const logged = get().loads.filter((l) => l.date === date);
  x += `<div class="sec">Tonight</div><div class="rows">
    <button class="r" data-act="load-log"><span class="pip ${logged.length ? "on" : ""}"></span><span class="grow"><span class="t">${esc(day.night || "Nothing scheduled")}</span><br><span class="s">${logged.length ? logged.map((l) => `${l.min} min, effort ${l.rpe}/10`).join(" + ") : "Log it after, so recovery counts it"}</span></span><span class="chev">${I.chev}</span></button></div>
    <div class="sec">Routines</div><div class="rows">${day.am ? routineRow(day.am, date, "This morning") : ""}${routineRow("nightly", date, "Before bed")}</div>`;

  const rc = B.recap(date);
  if (rc.lifts || rc.practices || rc.games) x += `<div class="sec">This week</div><button class="r" data-act="recap" style="border-top:1px solid var(--line)"><span class="grow"><span class="t">${rc.lifts} lifts, ${rc.sets} sets${rc.prs.length ? `, ${rc.prs.length} PR${rc.prs.length > 1 ? "s" : ""}` : ""}</span><br><span class="s">Open your weekly recap</span></span><span class="chev">${I.chev}</span></button>`;

  x += `<div class="sec">Any session</div><div class="rows">${Object.entries(P.sessions).filter(([k]) => k !== day.lift && k !== day.am && k !== "nightly").map(([k, S2]) =>
    `<button class="r" data-act="${S2.kind === "lift" ? "checkin" : "open-routine"}" data-key="${k}"><span class="pip ${S2.kind === "lift" ? "lift" : ""}"></span><span class="grow"><span class="t">${esc(S2.title)}</span><br><span class="s">${esc(S2.sub || "")}</span></span><span class="chev">${I.chev}</span></button>`).join("")}</div>`;
  return x;
};
function ring(r) {
  const R = 96, C = 2 * Math.PI * R;
  if (!r) return `<div class="ring"><svg viewBox="0 0 224 224"><circle cx="112" cy="112" r="${R}" fill="none" class="empty-ring" stroke-width="14"/></svg><div class="val"><div class="score" style="color:var(--dim)">—</div><div class="of">Tap to check in</div></div></div>`;
  return `<div class="ring" style="--tone:${TONE[r.key]}"><svg viewBox="0 0 224 224" aria-hidden="true"><circle cx="112" cy="112" r="${R}" fill="none" stroke="var(--raised)" stroke-width="14"/><circle class="arc" cx="112" cy="112" r="${R}" fill="none" stroke="${TONE[r.key]}" stroke-width="14" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C}" data-off="${C * (1 - r.score / 100)}"/></svg>
    <div class="val"><div class="score" aria-label="Readiness ${r.score} out of 100">${r.score}</div><div class="of">Readiness</div></div></div>`;
}
after.today = () => requestAnimationFrame(() => document.querySelectorAll(".arc").forEach((a) => (a.style.strokeDashoffset = a.dataset.off)));
function routineRow(key, date, label) {
  const S = plan().sessions[key]; if (!S) return "";
  const t = (get().checks[`${date}:${key}`] || []).length, n = S.ex.length;
  return `<button class="r" data-act="open-routine" data-key="${key}"><span class="pip ${t >= n ? "on" : ""}"></span><span class="grow">${label ? `<span class="s">${esc(label)}</span><br>` : ""}<span class="t">${esc(S.title)}</span></span><span class="count">${t}/${n}</span><span class="chev">${I.chev}</span></button>`;
}
const noteHTML = (n) => `<div class="note ${n.tone}"><div><b>${esc(n.t)}</b><p>${esc(n.d)}</p></div></div>`;

function readyDetail() {
  const r = B.readiness(); if (!r) return;
  sheet(`<div style="display:grid;justify-items:center">${ring(r)}<div class="band" style="--tone:${TONE[r.key]}">${esc(r.t)}</div></div>
    <div class="sec">What's driving it</div><div class="rows">${r.parts.map((p) => `<div class="mrow"><span><b style="font-weight:600">${esc(p.k)}</b><br><span class="tiny muted">${esc(p.d)}</span></span><span class="bar2"><i style="width:${p.s}%;background:${TONE[B.recTone(p.s)]}"></i></span><span class="num tiny" style="text-align:right">${esc(p.v)}</span></div>`).join("")}</div>
    <p class="tiny muted" style="margin-top:12px">Compared against your own last 3 weeks. Scores are a guide, not a diagnosis. How your hip feels always wins.</p>
    <div class="stack"><button class="btn block" data-act="close">Close</button></div>`);
  after.sheet();
}

// ── CHECK-IN ─────────────────────────────────────────
let ci = null;
function openCheckin(key) {
  const last = get().checkins.filter((c) => c.date === iso()).pop(), h = B.healthOn(iso());
  ci = { key, level: last?.level ?? 2, areas: last?.areas || [], flags: [], sleep: h?.sleep ? null : 7.5, needSleep: !h?.sleep };
  sheet(ciHTML());
}
function ciHTML() {
  const P = plan(), S = ci.key ? P.sessions[ci.key] : null, v = L.soreVerdict(ci.level);
  if (ci.flags.length) return `<div class="stop"><div class="sign">!</div><h2>Stop lifting today</h2><p class="muted" style="margin:8px 0">${esc(ci.flags.join(", "))}</p><p>Tell a parent and your PT. Dark urine, big swelling or weakness means getting checked today.</p>
    <div class="stack"><button class="btn go block" data-act="ci-go" data-v="recovery">Gentle recovery only</button><button class="btn quiet block" data-act="ci-flag-clear">I tapped a flag by mistake</button></div></div>`;
  return `<h2 style="text-align:center">How sore are you?</h2>${S ? `<p class="muted small" style="text-align:center;margin-top:4px">Before ${esc(S.title)}</p>` : ""}
    <div class="big" id="ciNum" style="color:${TONE[v.tone === "good" ? "ready" : v.tone === "watch" ? "steady" : "low"]};margin-top:10px">${ci.level}</div>
    <input type="range" min="0" max="10" step="1" value="${ci.level}" data-act="ci-level" aria-label="Soreness from 0 to 10"><div class="scale"><span>0, fresh</span><span>10, wrecked</span></div>
    <div class="sec">Where</div><div class="chips">${["legs", "upper", "core"].map((a) => `<button class="chip" data-act="ci-area" data-v="${a}" aria-pressed="${ci.areas.includes(a)}">${a[0].toUpperCase() + a.slice(1)}</button>`).join("")}</div>
    ${ci.needSleep ? `<div class="sec">Sleep last night</div><div class="stepper"><button data-act="ci-sleep" data-v="-0.5" aria-label="Less sleep">−</button><span class="cond" style="font-size:44px;min-width:110px;text-align:center" id="ciSleep">${ci.sleep.toFixed(1)} h</span><button data-act="ci-sleep" data-v="0.5" aria-label="More sleep">+</button></div>` : ""}
    <div id="ciDyn">${ciDyn()}</div>
    <details style="margin-top:14px"><summary class="muted small" style="min-height:44px;display:flex;align-items:center">Something feel wrong? Red flags</summary><div class="rows">${P.redFlags.map((f, i) => `<button class="r" data-act="ci-flag" data-v="${i}"><span class="grow">${esc(f)}</span></button>`).join("")}</div></details>`;
}
function previewReady() {
  const D = get(), date = iso(), h0 = D.health[date];
  D.checkins.push({ date, level: ci.level, areas: ci.areas, flags: [] });
  if (ci.needSleep) D.health[date] = { ...(h0 || {}), sleep: ci.sleep * 60 };
  const r = B.readiness(date);
  D.checkins.pop(); if (h0) D.health[date] = h0; else delete D.health[date];
  return r;
}
function ciDyn() {
  const S = ci.key ? plan().sessions[ci.key] : null, v = L.soreVerdict(ci.level), r = previewReady();
  const low = v.tone === "warn" || r?.key === "low", mid = !low && (v.tone === "watch" || r?.key === "steady");
  const head = r ? `<div class="note ${r.key}"><div><b>Readiness ${r.score}: ${esc(r.t)}</b><p>${esc(low ? "Recovery or the minimum session today." : v.d)}</p></div></div>` : noteHTML(v);
  if (!S) return `${head}<div class="stack"><button class="btn go block" data-act="ci-save">Save check-in</button></div>`;
  return `${head}<div class="stack">${low
    ? `<button class="btn go block" data-act="ci-go" data-v="recovery">Do recovery instead</button><button class="btn block" data-act="ci-go" data-v="minimum">Minimum session</button><button class="btn quiet block" data-act="ci-go" data-v="${ci.key}">Train anyway (auto-adjusted)</button>`
    : `<button class="btn go block" data-act="ci-go" data-v="${ci.key}">Start ${esc(S.title)}</button>${mid && ci.key !== "minimum" ? `<button class="btn block" data-act="ci-go" data-v="minimum">20 min minimum session</button>` : ""}`}</div>`;
}
function commitCheckin() {
  const D = get(), date = iso();
  D.checkins.push({ date, level: ci.level, areas: ci.areas, flags: ci.flags });
  if (ci.needSleep && !ci.flags.length) B.ingestHealth({ date, sleep: ci.sleep * 60 }, "manual");
  save();
}
function startWorkout(key) {
  commitCheckin();
  const date = iso(), S = plan().sessions[key];
  if (S.kind !== "lift") { closeSheet(); location.hash = `routine/${key}`; return; }
  const r = B.readiness(date);
  const w = L.buildWorkout(key, { date, level: ci.level, areas: ci.areas, full: get().settings.fullDay, ready: r?.score });
  get().active = { ...w, date, startedAt: Date.now(), soreness: ci.level, areas: ci.areas, full: get().settings.fullDay };
  save(); closeSheet(); location.hash = "workout";
}

// ── WORKOUT ──────────────────────────────────────────
VIEWS.workout = () => {
  const a = get().active;
  let x = `<div class="wbar"><button class="round" data-act="w-quit" aria-label="Discard workout">${I.x}</button><div class="grow"><div class="ttl">${esc(a.title)}</div><div class="clock" id="clock">${mmss((Date.now() - a.startedAt) / 1000)}</div></div><button class="btn go" data-act="w-finish">Finish</button></div>`;
  if (a.tip) x += `<p class="muted small" style="margin:6px 0 4px">${esc(a.tip)}</p>`;
  if (a.notes.length) x += a.notes.map(noteHTML).join("");
  x += a.ex.map(exHTML).join("");
  x += `<div class="stack" style="margin-top:22px"><button class="btn go block" data-act="w-finish">Finish workout</button></div><div style="height:100px"></div>`;
  return x;
};
function exHTML(e, i) {
  const all = e.sets.length && e.sets.every((s) => s.done);
  const tw = +e.sets.find((s) => !s.done)?.w || e.target || 0;
  const pm = e.bar && tw ? B.plateMath(tw) : null;
  const plates = pm ? `<span class="pl">${pm.side.length ? `${pm.side.join(" + ")} a side` : "Empty bar"}${pm.exact ? "" : `, closest ${pm.lower}`}</span>` : "";
  const target = e.prev ? `<div class="target">Last time: ${e.prev.sets.map((s) => `${s.w || "BW"}×${s.r}`).join(", ")}${e.target ? `. Today: <b>${e.target} lb</b>` : ""}${plates ? `. ${plates}` : ""}</div>${e.why ? `<div class="cue">${esc(e.why)}</div>` : ""}` : plates ? `<div class="target">${plates}</div>` : "";
  const wu = e.bar && tw && !e.sets.some((s) => s.done) ? B.warmups(tw) : [];
  const rows = e.sets.map((s, j) => e.log === false
    ? `<div class="set simple ${s.done ? "done" : ""}" data-i="${i}" data-j="${j}"><span class="n">${j + 1}</span><span class="lbl">${esc(e.reps)}</span><button class="tick" data-act="tick" aria-label="Set ${j + 1} done">${I.check}</button></div>`
    : `<div class="set ${s.done ? "done" : ""} ${s.pr ? "pr" : ""}" data-i="${i}" data-j="${j}"><span class="n">${s.pr ? "PR" : j + 1}</span><input inputmode="decimal" placeholder="${esc(s.ghost ? s.ghost.split("×")[0] : "lb")}" value="${esc(s.w)}" data-f="w" aria-label="Set ${j + 1} weight"><span class="x">×</span><input inputmode="numeric" placeholder="${esc(s.ghost ? s.ghost.split("×")[1] : L.topRep(e.reps) || "reps")}" value="${esc(s.r)}" data-f="r" aria-label="Set ${j + 1} reps"><button class="tick" data-act="tick" aria-label="Set ${j + 1} done">${I.check}</button></div>`).join("");
  return `<section class="ex ${all ? "complete" : ""}" id="ex${i}"><div class="ex-h"><div><h3>${esc(e.name)}</h3><div class="rx">${e.sets.length} × ${esc(e.reps)}${e.rir ? `, ${esc(e.rir)} in reserve` : ""}${e.rest ? `, ${mmss(e.rest)} rest` : ""}</div></div></div>
    ${e.note ? `<div class="cue">${esc(e.note)}</div>` : ""}${target}
    ${wu.length ? `<div class="warm" aria-label="Warm-up sets">${wu.map((w) => `<span>${w.w}×${w.r}</span>`).join("")}</div>` : ""}
    <div class="sets">${rows}</div>
    <div class="ex-foot"><button data-act="set-add" data-i="${i}">Add set</button>${e.sets.length > 1 ? `<button data-act="set-del" data-i="${i}">Remove set</button>` : ""}${e.bar ? `<button data-act="plates" data-v="${tw || get().settings.bar}">Plates</button>` : ""}${e.alts?.length ? `<button data-act="swap" data-i="${i}">Swap</button>` : ""}</div></section>`;
}
let clockT;
after.workout = () => { clearInterval(clockT); clockT = setInterval(() => { const c = $("#clock"); if (!c || !get().active) return clearInterval(clockT); c.textContent = mmss((Date.now() - get().active.startedAt) / 1000); }, 1000); };
function tick(el) {
  const row = el.closest(".set"), i = +row.dataset.i, j = +row.dataset.j, a = get().active, e = a.ex[i], s = e.sets[j];
  s.done = !s.done;
  if (s.done && e.log !== false) {
    const [wIn, rIn] = row.querySelectorAll("input");
    if (s.w === "" || s.w == null) { s.w = +wIn.placeholder || 0; wIn.value = s.w || ""; }
    if (s.r === "" || s.r == null) { s.r = +rIn.placeholder || 0; rIn.value = s.r || ""; }
    const nx = e.sets[j + 1]; if (nx && !nx.done && (nx.w === "" || nx.w == null)) { nx.w = s.w; const ni = row.nextElementSibling?.querySelector("input"); if (ni) ni.value = s.w || ""; }
    // live PR check against everything before today
    const prior = L.exerciseHistory(e.id).filter((h) => h.date < a.date).map((h) => h.e1rm);
    const sessionBest = Math.max(0, ...e.sets.filter((q, k) => q.done && k !== j && q.w > 0).map((q) => L.e1rm(+q.w, +q.r)));
    const me = s.w > 0 ? L.e1rm(+s.w, +s.r) : 0;
    if (prior.length && me > Math.max(...prior) && me > sessionBest) { s.pr = true; row.classList.add("pr"); row.querySelector(".n").textContent = "PR"; toast(`New PR: ${e.name}, ${s.w} × ${s.r}`, "pr"); }
  } else { s.pr = false; row.classList.remove("pr"); row.querySelector(".n").textContent = j + 1; }
  row.classList.toggle("done", s.done);
  $(`#ex${i}`).classList.toggle("complete", e.sets.every((q) => q.done));
  save();
  if (s.done) {
    const lastSet = i === a.ex.length - 1 && e.sets.every((q) => q.done);
    if (e.rest && !lastSet) startRest(e.rest, e.sets.every((q) => q.done) ? `Next: ${a.ex[i + 1]?.name || "done"}` : `${e.name}, set ${j + 2}`);
    if (e.sets.every((q) => q.done)) setTimeout(() => $(`#ex${i + 1}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 350);
  } else stopRest();
}
app.addEventListener("input", (ev) => {
  const t = ev.target;
  if (t.dataset.f && view === "workout") { const row = t.closest(".set"); const s = get().active.ex[+row.dataset.i].sets[+row.dataset.j]; s[t.dataset.f] = t.value === "" ? "" : +t.value; saveSoon(); }
});
let saveT; const saveSoon = () => { clearTimeout(saveT); saveT = setTimeout(save, 300); };

function swapSheet(i) {
  const e = get().active.ex[i];
  sheet(`<h2>Swap ${esc(e.name)}</h2><p class="muted small" style="margin:6px 0 10px">Same muscles, different movement. Use it if something pinches or the station's taken.</p>
    <div class="rows">${[{ id: e.orig?.id || e.id, name: e.orig?.name || e.name }, ...(e.orig?.alts || e.alts)].filter((a) => a.id !== e.id).map((a) => `<button class="r" data-act="swap-to" data-i="${i}" data-id="${esc(a.id)}" data-name="${esc(a.name)}"><span class="grow t">${esc(a.name)}</span><span class="chev">${I.chev}</span></button>`).join("")}</div>
    <div class="stack"><button class="btn quiet block" data-act="close">Keep ${esc(e.name)}</button></div>`);
}
function swapTo(i, id, name) {
  const a = get().active, e = a.ex[i];
  e.orig ||= { id: e.id, name: e.name, alts: e.alts, bar: e.bar };
  const back = id === e.orig.id;
  e.id = id; e.name = name; e.bar = back ? e.orig.bar : false;
  e.prev = L.prevSets(id, iso(new Date(parse(a.date) - 864e5)));
  e.target = e.prev ? Math.max(...e.prev.sets.map((s) => s.w)) : null; e.why = "";
  e.sets.forEach((s) => { if (!s.done) { s.w = e.target ?? ""; s.ghost = ""; } });
  save(); closeSheet(); keepScroll(render); toast(`Swapped to ${name}`);
}

// plate calculator sheet
let plateW = 135;
function plateSheet(w) { plateW = Math.max(get().settings.bar, +w || 135); sheet(`<div id="plateBody">${plateHTML()}</div>`); }
function plateHTML() {
  const m = B.plateMath(plateW), { bar, plates } = get().settings;
  const pl = m.side.map((p) => `<span class="p ${[45, 25, 10, 5].includes(p) ? "p" + p : "pX"}" title="${p} lb"></span>`), side = pl.join(""), left = [...pl].reverse().join("");
  return `<h2 style="text-align:center">Plate math</h2><div class="stepper"><button data-act="pl-adj" data-v="-5" aria-label="5 lb less">−</button><span class="cond num" style="font-size:64px;min-width:150px;text-align:center">${plateW}</span><button data-act="pl-adj" data-v="5" aria-label="5 lb more">+</button></div>
    <div class="platebar" aria-hidden="true"><span class="sleeve"></span>${left}<span class="shaft"></span>${side}<span class="sleeve"></span></div>
    <p style="text-align:center;font-size:18px;margin-top:8px"><b>${m.side.length ? m.side.join(" + ") : "Nothing"}</b> on each side</p>
    <p class="muted small" style="text-align:center;margin-top:4px">${m.exact ? `${bar} lb bar + ${(plateW - bar) / 2} lb a side` : `Can't make ${plateW} exactly. Closest: ${m.lower}${m.upper ? ` or ${m.upper}` : ""} lb.`}</p>
    <p class="tiny dim" style="text-align:center;margin-top:10px">Your plates: ${plates.join(", ")} lb. Change them in Settings.</p>
    <div class="stack"><button class="btn block" data-act="close">Done</button></div>`;
}

function finishSheet() {
  const a = get().active;
  const done = a.ex.flatMap((e) => e.sets.filter((s) => s.done));
  const vol = done.reduce((t, s) => t + (+s.w || 0) * (+s.r || 0), 0);
  const prs = a.ex.filter((e) => e.sets.some((s) => s.pr)).map((e) => e.name);
  sheet(`<h2>Session done.</h2><div class="tiles" style="margin-top:16px"><div class="tile"><div class="v">${done.length}</div><div class="k">sets</div></div><div class="tile"><div class="v">${mmss((Date.now() - a.startedAt) / 1000)}</div><div class="k">time</div></div><div class="tile"><div class="v">${vol >= 1000 ? (vol / 1000).toFixed(1) + "k" : vol}</div><div class="k">lb moved</div></div></div>
    ${prs.length ? `<div class="note good"><div><b>New PR${prs.length > 1 ? "s" : ""}</b><p>${esc(prs.join(", "))}</p></div></div>` : ""}
    <div class="sec">How did it feel? Anything pinch?</div><textarea id="fNotes" rows="3" placeholder="Optional"></textarea>
    <div class="stack"><button class="btn go block" data-act="w-save" ${done.length ? "" : "disabled"}>Save workout</button><button class="btn quiet block" data-act="close">Keep going</button></div>`);
}
function saveWorkout() {
  const a = get().active;
  get().sessions.push({ id: uid(), date: a.date, key: a.key, kind: "lift", title: a.title, full: a.full, soreness: a.soreness, areas: a.areas, startedAt: a.startedAt, endedAt: Date.now(), notes: $("#fNotes")?.value || "",
    ex: a.ex.map((e) => ({ id: e.id, name: e.name, group: e.group, muscles: e.muscles, log: e.log !== false, reps: e.reps, sets: e.sets.map((s) => ({ w: +s.w || 0, r: +s.r || 0, done: !!s.done })) })) });
  get().active = null; save(); stopRest(); closeSheet(); toast("Workout saved"); location.hash = "today";
}

// ── REST TIMER ───────────────────────────────────────
const rest = { end: 0, total: 0, fired: false, t: null };
function startRest(sec, label) {
  unlockAudio(); Object.assign(rest, { end: Date.now() + sec * 1000, total: sec, fired: false });
  $("#restLab").textContent = label; $("#rest").classList.add("on"); $("#rest").classList.remove("go");
  clearInterval(rest.t); rest.t = setInterval(restTick, 200); restTick();
}
function restTick() {
  const left = (rest.end - Date.now()) / 1000;
  $("#restT").textContent = left > 0 ? mmss(Math.ceil(left)) : "Go";
  $("#restRing").style.width = `${Math.max(0, Math.min(100, (1 - left / rest.total) * 100))}%`;
  if (left <= 0 && !rest.fired) { rest.fired = true; $("#rest").classList.add("go"); beep(); navigator.vibrate?.([200, 100, 200]); setTimeout(() => { if (rest.fired) stopRest(); }, 8000); }
}
function stopRest() { clearInterval(rest.t); $("#rest").classList.remove("on", "go"); rest.fired = false; }
let actx;
function unlockAudio() { try { actx ||= new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === "suspended") actx.resume(); } catch {} }
function beep() {
  if (!get().settings.sound || !actx) return;
  [0, 0.22, 0.44].forEach((t, i) => { const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = i === 2 ? 1320 : 880; o.connect(g); g.connect(actx.destination); const s = actx.currentTime + t; g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(0.35, s + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.18); o.start(s); o.stop(s + 0.2); });
}
let lock = null;
async function wake(on) {
  try {
    if (on && get().settings.wake && "wakeLock" in navigator && !lock) { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => (lock = null)); }
    if (!on && lock) { await lock.release(); lock = null; }
  } catch {}
}

// ── ROUTINE ──────────────────────────────────────────
VIEWS.routine = () => {
  const S = plan().sessions[arg]; if (!S) return `<div class="empty">That routine isn't in your plan.</div>`;
  const ticks = get().checks[`${iso()}:${arg}`] || [];
  return `<header class="top"><button class="round" data-act="back" aria-label="Back">${I.back}</button><span class="count" id="rcount">${ticks.length}/${S.ex.length}</span></header>
    <div class="date">${esc(S.sub || "")}</div><h1 style="margin-bottom:8px">${esc(S.title)}</h1>${S.tip ? `<p class="muted" style="margin-bottom:12px">${esc(S.tip)}</p>` : ""}
    <div style="border-top:1px solid var(--line)">${S.ex.map((e) => `<div class="check" role="checkbox" tabindex="0" aria-checked="${ticks.includes(e.id)}" data-act="rtick" data-id="${esc(e.id)}"><span class="box">${I.check}</span><span class="grow"><span class="nm">${esc(e.name)}</span><br><span class="rp">${esc(e.reps || "")}</span></span>${e.secs ? `<button class="timer-btn" data-act="hold" data-v="${e.secs}" data-n="${esc(e.name)}">${mmss(e.secs)} timer</button>` : ""}</div>`).join("")}</div>
    <div class="stack"><button class="btn block" data-act="back">Done</button></div>`;
};

// ── BODY ─────────────────────────────────────────────
VIEWS.body = () => {
  const rec = B.recovery(), date = iso(), ac = B.acwr(date), series = B.loadSeries(28, date), mx = Math.max(1, ...series.map((x) => x.v));
  const sorted = Object.entries(rec).sort((a, b) => a[1].pct - b[1].pct);
  const fresh = sorted.filter(([, v]) => v.pct >= 80).length;
  return `<header class="top"><div><div class="date">${fresh} of ${sorted.length} muscle groups fresh</div><h1>Body</h1></div></header>
    <div class="bodymap"><figure style="margin:0">${bodySVG("front", rec)}<figcaption>Front</figcaption></figure><figure style="margin:0">${bodySVG("back", rec)}<figcaption>Back</figcaption></figure></div>
    <div class="row tiny muted" style="justify-content:center;gap:16px;margin-top:10px"><span class="row" style="gap:6px"><i class="pip" style="background:var(--ready)"></i>Fresh</span><span class="row" style="gap:6px"><i class="pip" style="background:var(--steady)"></i>Recovering</span><span class="row" style="gap:6px"><i class="pip" style="background:var(--low)"></i>Still taxed</span></div>
    <div class="sec">Recovery by muscle</div><div style="border-top:1px solid var(--line)">${sorted.map(([m, v]) => `<div class="mrow"><span>${esc(B.MUSCLES[m])}<br><span class="tiny muted">${v.last ? `Trained ${ago(v.last)}` : "Not trained in 4 days"}</span></span><span class="bar2"><i style="width:${v.pct}%;background:${TONE[B.recTone(v.pct)]}"></i></span><span class="num small" style="text-align:right">${v.pct}%</span></div>`).join("")}</div>
    <p class="tiny dim" style="margin-top:8px">Built from your logged sets, soccer sessions and soreness check-ins.</p>
    <div class="sec">Training load, 4 weeks<button data-act="load-log">Log practice</button></div>
    <div class="loadbars" aria-label="Daily training load">${series.map((s, i) => `<i class="${i === series.length - 1 ? "today" : s.v ? "on" : ""}" style="height:${(s.v / mx) * 100}%" title="${s.date}: ${s.v}"></i>`).join("")}</div>
    <p class="small muted" style="margin-top:10px">${ac ? `This week is <b style="color:var(--chalk)">${ac.ratio.toFixed(2)}×</b> your 4-week average. ${ac.ratio > 1.5 ? "That's a spike, so ease off." : ac.ratio < 0.8 ? "Lighter than usual." : "Right in the safe zone (0.8 to 1.3)."}` : "Log lifts and practices to see your load."}</p>
    <div class="sec">Apple Health</div>${healthBlock()}`;
};
function ago(t) { const h = (Date.now() - t) / 36e5; return h < 20 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} day${Math.round(h / 24) > 1 ? "s" : ""} ago`; }
function healthBlock() {
  const h = B.healthOn(iso()) || {}, url = get().settings.healthUrl;
  return `<div style="border-top:1px solid var(--line)">
    <div class="field"><span>Sleep</span><b class="num">${h.sleep ? B.hm(h.sleep) : "—"}</b></div>
    <div class="field"><span>HRV</span><b class="num">${h.hrv ? Math.round(h.hrv) + " ms" : "—"}</b></div>
    <div class="field"><span>Resting heart rate</span><b class="num">${h.rhr ? Math.round(h.rhr) + " bpm" : "—"}</b></div>
    ${h.protein || h.kcal ? `<div class="field"><span>Food (from Apple Health)</span><b class="num">${h.protein ? Math.round(h.protein) + " g protein" : ""}${h.kcal ? `, ${Math.round(h.kcal)} kcal` : ""}</b></div>` : ""}</div>
    <div class="stack"><button class="btn block" data-act="health-edit">Enter today's numbers</button>${url ? `<button class="btn quiet block" data-act="health-pull">Sync from your Mac mini now</button>` : ""}</div>
    <p class="tiny dim" style="margin-top:8px">${url ? "Auto-sync is on. Rep pulls new Watch data every time it opens." : "Automatic Apple Watch sync is coming with the Mac mini setup. Until then, enter sleep by hand or let the soreness check-in ask."}</p>`;
}
function bodySVG(side, rec) {
  const col = (m) => { const p = rec[m]?.pct ?? 100; return `fill="${TONE[B.recTone(p)]}" fill-opacity="${p >= 80 ? 0.5 : p >= 50 ? 0.8 : 0.95}"`; };
  const base = `fill="var(--raised)"`;
  const sk = `stroke="var(--night)" stroke-width="2"`;
  const neutral = `<circle cx="70" cy="24" r="14" ${base}/><rect x="63" y="36" width="14" height="12" rx="4" ${base}/>
    <rect x="44" y="48" width="52" height="102" rx="22" ${base}/>
    <ellipse cx="29" cy="140" rx="7" ry="22" ${base}/><ellipse cx="111" cy="140" rx="7" ry="22" ${base}/><circle cx="28" cy="168" r="6" ${base}/><circle cx="112" cy="168" r="6" ${base}/>
    <ellipse cx="56" cy="186" rx="13" ry="36" ${base}/><ellipse cx="84" cy="186" rx="13" ry="36" ${base}/>
    <ellipse cx="56" cy="244" rx="9" ry="26" ${base}/><ellipse cx="84" cy="244" rx="9" ry="26" ${base}/><ellipse cx="55" cy="274" rx="9" ry="5" ${base}/><ellipse cx="85" cy="274" rx="9" ry="5" ${base}/>`;
  const front = `<ellipse cx="43" cy="62" rx="12" ry="12" ${col("shoulders")} ${sk}/><ellipse cx="97" cy="62" rx="12" ry="12" ${col("shoulders")} ${sk}/>
    <path d="M69 56 C58 53 49 57 48 69 C48 82 58 88 69 85 Z" ${col("chest")} ${sk}/><path d="M71 56 C82 53 91 57 92 69 C92 82 82 88 71 85 Z" ${col("chest")} ${sk}/>
    <ellipse cx="34" cy="98" rx="8" ry="19" ${col("biceps")} ${sk}/><ellipse cx="106" cy="98" rx="8" ry="19" ${col("biceps")} ${sk}/>
    <rect x="57" y="90" width="26" height="52" rx="10" ${col("core")} ${sk}/>
    <ellipse cx="55" cy="186" rx="12" ry="33" ${col("quads")} ${sk}/><ellipse cx="85" cy="186" rx="12" ry="33" ${col("quads")} ${sk}/>
    <ellipse cx="65" cy="168" rx="4.5" ry="20" ${col("adductors")} ${sk}/><ellipse cx="75" cy="168" rx="4.5" ry="20" ${col("adductors")} ${sk}/>`;
  const back = `<path d="M52 52 L88 52 L84 84 L56 84 Z" ${col("upperback")} ${sk} stroke-linejoin="round"/>
    <ellipse cx="43" cy="62" rx="12" ry="12" ${col("shoulders")} ${sk}/><ellipse cx="97" cy="62" rx="12" ry="12" ${col("shoulders")} ${sk}/>
    <path d="M55 86 C46 98 48 118 63 130 L67 88 Z" ${col("lats")} ${sk}/><path d="M85 86 C94 98 92 118 77 130 L73 88 Z" ${col("lats")} ${sk}/>
    <ellipse cx="34" cy="98" rx="8" ry="19" ${col("triceps")} ${sk}/><ellipse cx="106" cy="98" rx="8" ry="19" ${col("triceps")} ${sk}/>
    <ellipse cx="59" cy="152" rx="12" ry="13" ${col("glutes")} ${sk}/><ellipse cx="81" cy="152" rx="12" ry="13" ${col("glutes")} ${sk}/>
    <ellipse cx="56" cy="194" rx="11" ry="25" ${col("hamstrings")} ${sk}/><ellipse cx="84" cy="194" rx="11" ry="25" ${col("hamstrings")} ${sk}/>
    <ellipse cx="56" cy="240" rx="9" ry="19" ${col("calves")} ${sk}/><ellipse cx="84" cy="240" rx="9" ry="19" ${col("calves")} ${sk}/>`;
  return `<svg viewBox="0 0 140 284" role="img" aria-label="${side} muscle recovery map">${neutral}${side === "front" ? front : back}</svg>`;
}

// ── PROGRESS ─────────────────────────────────────────
let pickEx = null;
VIEWS.progress = () => {
  const date = iso(), cyc = L.cycleInfo(date), exs = L.loggedExercises(), rc = B.recap(date);
  if (!pickEx || !exs.some((e) => e.id === pickEx)) pickEx = exs[0]?.id;
  let x = `<header class="top"><div><div class="date">Cycle ${cyc.round}, week ${cyc.week}</div><h1>Progress</h1></div><a class="round" href="#history" aria-label="History"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg></a></header>
    <div class="tiles"><div class="tile"><div class="v">${L.weekCount(date)}<span class="dim" style="font-size:20px">/${L.plannedLiftsPerWeek()}</span></div><div class="k">lifts this week</div></div><div class="tile"><div class="v">${L.streak(date)}</div><div class="k">week streak</div></div><div class="tile"><div class="v">${L.lifts().length}</div><div class="k">total lifts</div></div></div>
    <div class="sec">This week<button data-act="recap">Share recap</button></div>${recapCard(rc)}`;
  x += `<div class="sec">Strength</div>`;
  if (!exs.length) x += `<p class="empty">Log a lift with weights and your estimated max shows up here.</p>`;
  else {
    const hist = L.exerciseHistory(pickEx).slice(-16), last = hist[hist.length - 1], first = hist[0];
    x += `<div class="hscroll">${exs.map((e) => `<button class="chip" data-act="pick-ex" data-v="${esc(e.id)}" aria-pressed="${e.id === pickEx}">${esc(e.name)}</button>`).join("")}</div>
      <div class="row" style="margin-top:16px;align-items:flex-end"><div class="grow"><div class="tiny muted">Estimated max</div><div class="cond num" style="font-size:52px;line-height:1">${last.e1rm}<span class="muted" style="font-size:20px"> lb</span></div></div>${hist.length > 1 ? `<span class="chip" style="min-height:32px;display:inline-flex;align-items:center;${last.e1rm >= first.e1rm ? "color:var(--ready)" : ""}">${last.e1rm >= first.e1rm ? "+" : ""}${last.e1rm - first.e1rm} lb</span>` : ""}</div>
      <div class="fig" id="figEx"></div>
      <table class="mini" style="margin-top:6px">${hist.slice(-5).reverse().map((q) => `<tr><td>${esc(fmt(q.date, { month: "short", day: "numeric" }))}</td><td class="muted">${q.sets.map((s) => `${s.w}×${s.r}`).join("  ")}</td><td>${q.e1rm}</td></tr>`).join("")}</table>`;
  }
  const ck = get().checkins.slice(-20);
  x += `<div class="sec">Soreness</div>${ck.length ? `<div class="fig" id="figSore" style="height:150px"></div>` : `<p class="empty">Your 0 to 10 check-ins show up here.</p>`}`;
  const v = L.setsByGroup(7, date), T = plan().rules.weeklySetTarget;
  x += `<div class="sec">Hard sets, last 7 days</div><div class="vol">${["legs", "upper", "core"].map((g) => { const [lo, hi] = T[g], top = hi * 1.4; return `<div><div class="row"><span class="grow">${g[0].toUpperCase() + g.slice(1)}</span><span class="num">${v[g]} <span class="dim small">of ${lo}-${hi}</span></span></div><div class="track"><div class="zone" style="left:${(lo / top) * 100}%;width:${((hi - lo) / top) * 100}%"></div><div class="fill" style="width:${Math.min(100, (v[g] / top) * 100)}%"></div></div></div>`; }).join("")}</div>`;
  const start = mondayOf(parse(date)); start.setDate(start.getDate() - 77);
  const liftDays = new Set(L.lifts().map((s) => s.date)), rDays = new Set(Object.entries(get().checks).filter(([, q]) => q.length).map(([k]) => k.split(":")[0]));
  let cols = ""; for (let w = 0; w < 12; w++) { let c = ""; for (let d = 0; d < 7; d++) { const q = new Date(start); q.setDate(q.getDate() + w * 7 + d); const k = iso(q); c += `<i class="${liftDays.has(k) ? "l" : rDays.has(k) ? "r" : ""} ${k > date ? "f" : ""}"></i>`; } cols += `<div class="wk">${c}</div>`; }
  x += `<div class="sec">Last 12 weeks</div><div class="heat" aria-label="Training calendar">${cols}</div><div class="row tiny muted" style="gap:16px;margin-top:10px"><span class="row" style="gap:6px"><i class="pip lift"></i>Lift</span><span class="row" style="gap:6px"><i class="pip" style="background:rgba(255,46,136,.32)"></i>Routine</span></div>`;
  return x;
};
after.progress = () => {
  const fe = $("#figEx"); if (fe && pickEx) lineChart(fe, L.exerciseHistory(pickEx).slice(-16).map((q) => ({ y: q.e1rm, label: fmt(q.date, { month: "numeric", day: "numeric" }) })), { color: "var(--glove)" });
  const fs = $("#figSore"); if (fs) lineChart(fs, get().checkins.slice(-20).map((c) => ({ y: c.level, label: fmt(c.date, { month: "numeric", day: "numeric" }) })), { min: 0, max: 10, color: "var(--steady)" });
};
function recapCard(rc) {
  return `<div class="recap"><div class="tiny muted">Week of ${esc(fmt(rc.mon, { month: "long", day: "numeric" }))}</div><div class="rbig">${rc.lifts} lift${rc.lifts === 1 ? "" : "s"}</div>
    <div class="grid"><div><b>${rc.sets}</b><span>sets</span></div><div><b>${rc.vol >= 1000 ? (rc.vol / 1000).toFixed(1) + "k" : rc.vol}</b><span>lb moved</span></div><div><b>${rc.prs.length}</b><span>PRs</span></div>
    <div><b>${rc.sleep ? (rc.sleep / 60).toFixed(1) : "—"}</b><span>avg sleep (h)</span></div><div><b>${rc.ready ? Math.round(rc.ready) : "—"}</b><span>avg readiness</span></div><div><b>${rc.practices + rc.games}</b><span>practices + games</span></div></div>
    ${rc.prs.length ? `<p class="small" style="margin-top:14px">${rc.prs.map((p) => `${esc(p.name)} ${p.w}×${p.r}`).join(", ")}</p>` : ""}</div>`;
}
async function shareRecap() {
  const rc = B.recap(iso());
  try { await document.fonts.load('800 64px "Archivo"'); } catch {}
  const c = document.createElement("canvas"); c.width = 1080; c.height = 1350; const g = c.getContext("2d");
  g.fillStyle = "#07090d"; g.fillRect(0, 0, 1080, 1350);
  const grd = g.createRadialGradient(900, 120, 0, 900, 120, 700); grd.addColorStop(0, "rgba(255,46,136,.45)"); grd.addColorStop(1, "rgba(255,46,136,0)"); g.fillStyle = grd; g.fillRect(0, 0, 1080, 1350);
  const F = (w, s, st = "condensed") => `${st === "condensed" ? "" : ""}${w} ${s}px Archivo`;
  g.fillStyle = "#8a95a3"; g.font = F(500, 38, "n"); g.fillText(`Week of ${fmt(rc.mon, { month: "long", day: "numeric" })}`, 90, 150);
  g.fillStyle = "#eef2f6"; g.font = F(800, 200); g.fillText(`${rc.lifts} lifts`, 84, 340);
  const stats = [[rc.sets, "sets"], [rc.vol >= 1000 ? (rc.vol / 1000).toFixed(1) + "k" : rc.vol, "lb moved"], [rc.prs.length, "PRs"], [rc.sleep ? (rc.sleep / 60).toFixed(1) : "—", "avg sleep"], [rc.ready ? Math.round(rc.ready) : "—", "readiness"], [rc.streak, "week streak"]];
  stats.forEach(([v, k], i) => { const x = 90 + (i % 3) * 320, y = 560 + Math.floor(i / 3) * 230; g.fillStyle = "#eef2f6"; g.font = F(800, 110); g.fillText(String(v), x, y); g.fillStyle = "#8a95a3"; g.font = F(500, 34, "n"); g.fillText(k, x, y + 52); });
  g.fillStyle = "#ff2e88"; g.font = F(700, 40, "n"); rc.prs.slice(0, 3).forEach((p, i) => g.fillText(`PR  ${p.name} ${p.w}×${p.r}`, 90, 1080 + i * 58));
  g.fillStyle = "#5a6573"; g.font = F(600, 32, "n"); g.fillText("Rep", 90, 1290);
  const blob = await new Promise((r) => c.toBlob(r, "image/png")); const file = new File([blob], `rep-week-${rc.mon}.png`, { type: "image/png" });
  try { if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] }); } catch (e) { if (e.name === "AbortError") return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
}

// ── HISTORY ──────────────────────────────────────────
VIEWS.history = () => {
  const list = [...get().sessions].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.startedAt - a.startedAt));
  let x = `<header class="top"><button class="round" data-act="back" aria-label="Back">${I.back}</button></header><div class="date">${list.length} workouts</div><h1 style="margin-bottom:6px">History</h1>`;
  if (!list.length) return x + `<p class="empty">Finished workouts land here.</p>`;
  const groups = {}; for (const s of list) (groups[iso(mondayOf(parse(s.date)))] ||= []).push(s);
  for (const [wk, l] of Object.entries(groups)) x += `<div class="sec">Week of ${esc(fmt(wk, { month: "short", day: "numeric" }))}</div><div class="rows">${l.map((s) => { const n = s.ex.reduce((t, e) => t + e.sets.filter((q) => q.done).length, 0); return `<button class="r" data-act="hist" data-id="${s.id}"><span class="grow"><span class="t">${esc(s.title)}</span><br><span class="s">${esc(fmt(s.date, { weekday: "short", month: "short", day: "numeric" }))}, ${n} sets${s.endedAt ? `, ${Math.round((s.endedAt - s.startedAt) / 60000)} min` : ""}</span></span><span class="chev">${I.chev}</span></button>`; }).join("")}</div>`;
  return x;
};
function histSheet(id) {
  const s = get().sessions.find((q) => q.id === id); if (!s) return;
  sheet(`<div class="date">${esc(fmt(s.date))}</div><h2 style="margin-bottom:10px">${esc(s.title)}</h2><div style="border-top:1px solid var(--line)">${s.ex.filter((e) => e.sets.some((q) => q.done)).map((e) => `<div class="field" style="display:block"><b style="font-weight:600">${esc(e.name)}</b><div class="small muted num">${e.sets.filter((q) => q.done).map((q) => (e.log ? `${q.w || "BW"}×${q.r}` : "done")).join("  ")}</div></div>`).join("")}</div>
    ${s.notes ? `<p class="muted" style="margin-top:12px">${esc(s.notes)}</p>` : ""}<div class="stack"><button class="btn block" data-act="close">Close</button><button class="btn warn block" data-act="hist-del" data-id="${s.id}">Delete workout</button></div>`);
}

// ── GAFFER (coach) ───────────────────────────────────
const PRESETS = ["Review my last 4 weeks", "Plan my next leg day", "Something pinches. What do I swap?", "Am I recovering well enough?", "How do I get more defined abs?"];
let askQ = "";
VIEWS.gaffer = () => {
  const ins = L.insights(iso()), r = B.readiness(), top = ins.find((n) => n.tone === "warn") || ins.find((n) => n.tone === "watch") || ins[0];
  const say = r ? (r.key === "ready" ? `You're at ${r.score}. Good day to push the top of your ranges.` : r.key === "steady" ? `You're at ${r.score}. Stick to the plan and leave the PRs for another day.` : `You're at ${r.score}. Recovery wins today: minimum session or rest, and an early night.`) : "Check in on the Today tab and I'll tell you how hard to go today.";
  return `<header class="top"><div class="gaffer"><span class="badge" aria-hidden="true">G</span><div><h1>Gaffer</h1><div class="date">Your coach. Reads your logs on this phone.</div></div></div></header>
    <p class="say">${esc(say)}${top && top.tone !== "good" && top.tone !== "info" ? ` ${esc(top.t)}.` : ""}</p>
    <div class="sec">What I'm seeing</div><div style="border-top:1px solid var(--line)">${ins.map(noteHTML).join("")}</div>
    <div class="sec">Ask Gaffer anything</div>
    <div class="hscroll">${PRESETS.map((p) => `<button class="chip" data-act="preset" data-v="${esc(p)}" aria-pressed="${askQ === p}">${esc(p)}</button>`).join("")}</div>
    <textarea id="askQ" rows="3" placeholder="My left hip felt tight after squats. What should I change?" style="margin-top:12px">${esc(askQ)}</textarea>
    <div class="stack"><button class="btn go block" data-act="ask">Ask Gaffer in Claude</button><button class="btn quiet block" data-act="ask-copy">Copy for Claude</button></div>
    <p class="tiny dim" style="margin-top:8px">Opens Claude with your plan, last 4 weeks of lifts, check-ins, Watch data and what Gaffer noticed. It uses your Claude plan, so it's free. Nothing leaves your phone until you tap.</p>`;
};
async function askClaude(copyOnly) {
  const q = ($("#askQ")?.value || "").trim() || askQ || PRESETS[0], prompt = L.claudePrompt(q);
  try { await navigator.clipboard.writeText(prompt); } catch {}
  if (copyOnly) return toast("Copied. Paste it into Claude.");
  const short = prompt.length < 7000;
  toast(short ? "Opening Claude" : "Copied. Paste it into Claude.");
  const a = document.createElement("a"); a.href = short ? `https://claude.ai/new?q=${encodeURIComponent(prompt)}` : "https://claude.ai/new"; a.target = "_blank"; a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove();
}

// ── SETTINGS ─────────────────────────────────────────
VIEWS.settings = () => {
  const s = get().settings, edited = !!get().planOverride;
  const sw = (k, label) => `<div class="field"><span>${label}</span><button class="switch" role="switch" aria-checked="${!!s[k]}" data-act="toggle" data-v="${k}" aria-label="${label}"></button></div>`;
  return `<header class="top"><button class="round" data-act="back" aria-label="Back">${I.back}</button></header><h1 style="margin-bottom:6px">Settings</h1>
    <div class="sec">About me</div><textarea data-act="about" rows="4" placeholder="Age, sports, goals, injuries, PT rules, equipment. Gaffer shares it with Claude only when you tap Ask.">${esc(s.about || "")}</textarea>
    <p class="tiny dim" style="margin-top:6px">Saved on this phone only, never in the app's public code.</p>
    <div class="sec">Bar and plates</div><div style="border-top:1px solid var(--line)"><div class="field"><span>Bar weight (lb)</span><input type="number" inputmode="decimal" value="${s.bar}" data-act="bar"></div><div class="field"><span>Plates you own (lb)</span><input type="text" value="${esc(s.plates.join(", "))}" data-act="plates-own" style="width:150px;text-align:right"></div></div>
    <div class="sec">Cycle</div><div style="border-top:1px solid var(--line)"><div class="field"><span>Week 1 started</span><input type="date" value="${s.cycleStart}" data-act="cycle-date"></div><button class="r" data-act="cycle-now"><span class="grow" style="color:var(--glove);font-weight:600">Start a new cycle this week</span></button></div>
    <div class="sec">Workout</div><div style="border-top:1px solid var(--line)">${sw("sound", "Rest timer sound")}${sw("wake", "Keep screen awake")}</div>
    <p class="tiny dim" style="margin-top:6px">iPhone doesn't let web apps vibrate, so the timer beeps and flashes.</p>
    <div class="sec">Apple Health sync</div><div style="border-top:1px solid var(--line)"><div class="field"><span>Sync address</span><input type="url" placeholder="Set up with the Mac mini" value="${esc(s.healthUrl || "")}" data-act="health-url"></div></div>
    <p class="tiny dim" style="margin-top:6px">Your Mac mini will receive Watch data automatically and Rep will pull it here. No taps needed.</p>
    <div class="sec">Plan</div><div style="border-top:1px solid var(--line)"><button class="r" data-act="plan-edit"><span class="grow t">Edit plan</span><span class="s">${edited ? "Edited" : "Default"}</span><span class="chev">${I.chev}</span></button>${edited ? `<button class="r" data-act="plan-reset"><span class="grow" style="color:var(--low)">Go back to the default plan</span></button>` : ""}</div>
    <div class="sec">Your data</div><div style="border-top:1px solid var(--line)"><button class="r" data-act="export"><span class="grow t">Export backup</span><span class="chev">${I.chev}</span></button><label class="r" style="cursor:pointer"><span class="grow t">Import backup</span><input type="file" accept="application/json,.json" data-act="import" hidden><span class="chev">${I.chev}</span></label><button class="r" data-act="wipe"><span class="grow" style="color:var(--low)">Erase everything</span></button></div>
    <p class="tiny dim" style="text-align:center;margin-top:28px">Rep ${VERSION}</p>`;
};
function planSheet() {
  sheet(`<h2>Edit plan</h2><p class="muted small" style="margin:6px 0 10px">Change sets, reps, rest, exercises or the week. Keep each exercise's <b>id</b> the same so its history stays linked.</p>
    <textarea class="code" id="planTxt" spellcheck="false">${esc(JSON.stringify(plan(), null, 2))}</textarea>
    <div class="stack"><button class="btn go block" data-act="plan-save">Save plan</button><button class="btn quiet block" data-act="close">Cancel</button></div>`);
}
async function exportData() {
  const blob = new Blob([JSON.stringify({ app: "rep", version: VERSION, exported: new Date().toISOString(), data: get() }, null, 1)], { type: "application/json" });
  const file = new File([blob], `rep-backup-${iso()}.json`, { type: "application/json" });
  try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: "Rep backup" }); return; } } catch (e) { if (e.name === "AbortError") return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
}

// ── small sheets ─────────────────────────────────────
function healthSheet() {
  const h = B.healthOn(iso()) || {};
  sheet(`<h2>Today's numbers</h2><p class="muted small" style="margin:6px 0 8px">From the Health app or your Watch. Leave blank what you don't have.</p>
    <div style="border-top:1px solid var(--line)"><div class="field"><span>Sleep (hours)</span><input type="number" step="0.25" inputmode="decimal" id="hSleep" value="${h.sleep ? (h.sleep / 60).toFixed(2) : ""}"></div>
    <div class="field"><span>HRV (ms)</span><input type="number" inputmode="numeric" id="hHrv" value="${h.hrv ?? ""}"></div>
    <div class="field"><span>Resting HR (bpm)</span><input type="number" inputmode="numeric" id="hRhr" value="${h.rhr ?? ""}"></div></div>
    <div class="stack"><button class="btn go block" data-act="health-save">Save</button><button class="btn quiet block" data-act="close">Cancel</button></div>`);
}
let ld = null;
function loadSheet() {
  const day = L.dayPlan(iso());
  ld = { kind: /game/i.test(day.night || "") ? "game" : "practice", min: /1 hr/.test(day.night || "") ? 60 : 90, rpe: 6 };
  sheet(`<div id="ldBody">${loadHTML()}</div>`);
}
function loadHTML() {
  const K = [["practice", "Practice"], ["gk", "GK training"], ["game", "Game"], ["hoops", "Basketball"], ["other", "Other"]];
  return `<h2>Log a session</h2><div class="chips" style="margin-top:14px">${K.map(([k, n]) => `<button class="chip" data-act="ld-kind" data-v="${k}" aria-pressed="${ld.kind === k}">${n}</button>`).join("")}</div>
    <div class="sec">Minutes</div><div class="stepper"><button data-act="ld-min" data-v="-15" aria-label="15 minutes less">−</button><span class="cond num" style="font-size:52px;min-width:120px;text-align:center">${ld.min}</span><button data-act="ld-min" data-v="15" aria-label="15 minutes more">+</button></div>
    <div class="sec">How hard was it? <span class="num">${ld.rpe}/10</span></div><input type="range" min="1" max="10" value="${ld.rpe}" data-act="ld-rpe" aria-label="Effort from 1 to 10"><div class="scale"><span>1, easy walk-through</span><span>10, all-out</span></div>
    <div class="stack"><button class="btn go block" data-act="ld-save">Save session</button><button class="btn quiet block" data-act="close">Cancel</button></div>`;
}

function sheet(html) {
  closeSheet();
  const s = document.createElement("div"); s.className = "scrim"; s.id = "scrim";
  s.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div><div id="sheetBody">${html}</div></div>`;
  s.addEventListener("click", (e) => { if (e.target === s) closeSheet(); });
  document.body.appendChild(s);
}
after.sheet = () => requestAnimationFrame(() => document.querySelectorAll("#scrim .arc").forEach((a) => (a.style.strokeDashoffset = a.dataset.off)));
function closeSheet() { $("#scrim")?.remove(); }
function confirmSheet(title, body, ok, fn, danger = true) {
  sheet(`<h2>${esc(title)}</h2><p class="muted" style="margin-top:8px">${esc(body)}</p><div class="stack"><button class="btn block ${danger ? "warn" : "go"}" id="okBtn">${esc(ok)}</button><button class="btn quiet block" data-act="close">Cancel</button></div>`);
  $("#okBtn").onclick = () => { closeSheet(); fn(); };
}
let toastT;
function toast(msg, kind = "") { const t = $("#toast"); t.textContent = msg; t.className = `toast on ${kind}`; clearTimeout(toastT); toastT = setTimeout(() => (t.className = "toast"), kind === "pr" ? 3200 : 2200); }
function keepScroll(fn) { const y = scrollY; fn(); scrollTo(0, y); }
const reSheet = (id, html) => { const b = $(id); if (b) b.innerHTML = html; };

// ── one click handler ────────────────────────────────
document.addEventListener("click", (ev) => {
  const el = ev.target.closest("[data-act]"); if (!el) return;
  const act = el.dataset.act, v = el.dataset.v, D = get(), date = iso();
  unlockAudio();
  switch (act) {
    case "resume": location.hash = "workout"; break;
    case "games": D.settings.games[L.weekendKey(date)] = +v; save(); render(); break;
    case "len": D.settings.fullDay = v === "1"; save(); keepScroll(render); break;
    case "checkin": if (D.active) { confirmSheet("Workout in progress", "Finish or discard it before starting another.", "Go to workout", () => (location.hash = "workout"), false); break; } openCheckin(el.dataset.key); break;
    case "checkin-only": openCheckin(null); break;
    case "ready-detail": readyDetail(); break;
    case "open-routine": location.hash = `routine/${el.dataset.key}`; break;
    case "ci-area": ci.areas = ci.areas.includes(v) ? ci.areas.filter((a) => a !== v) : [...ci.areas, v]; reSheet("#sheetBody", ciHTML()); break;
    case "ci-sleep": ci.sleep = Math.min(12, Math.max(3, ci.sleep + +v)); $("#ciSleep").textContent = `${ci.sleep.toFixed(1)} h`; reSheet("#ciDyn", ciDyn()); break;
    case "ci-flag": ci.flags = [...new Set([...ci.flags, plan().redFlags[+v]])]; reSheet("#sheetBody", ciHTML()); break;
    case "ci-flag-clear": ci.flags = []; reSheet("#sheetBody", ciHTML()); break;
    case "ci-go": startWorkout(v); break;
    case "ci-save": commitCheckin(); closeSheet(); render(); toast("Checked in"); break;
    case "tick": tick(el); break;
    case "set-add": { const e = D.active.ex[+el.dataset.i]; const last = e.sets[e.sets.length - 1]; e.sets.push({ w: last?.w ?? "", r: "", done: false, ghost: last?.ghost || "" }); save(); keepScroll(render); break; }
    case "set-del": { D.active.ex[+el.dataset.i].sets.pop(); save(); keepScroll(render); break; }
    case "swap": swapSheet(+el.dataset.i); break;
    case "swap-to": swapTo(+el.dataset.i, el.dataset.id, el.dataset.name); break;
    case "plates": plateSheet(v); break;
    case "pl-adj": plateW = Math.max(D.settings.bar, plateW + +v); reSheet("#plateBody", plateHTML()); break;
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
      $("#rcount").textContent = `${list.size}/${n}`; if (list.size === n) toast("Routine done"); break;
    }
    case "hold": startRest(+v, el.dataset.n); break;
    case "back": history.length > 1 ? history.back() : (location.hash = "today"); break;
    case "load-log": loadSheet(); break;
    case "ld-kind": ld.kind = v; if (v === "game") ld.min = Math.max(ld.min, 80); if (v === "gk") ld.min = 60; reSheet("#ldBody", loadHTML()); break;
    case "ld-min": ld.min = Math.max(15, Math.min(240, ld.min + +v)); reSheet("#ldBody", loadHTML()); break;
    case "ld-save": D.loads.push({ id: uid(), date, kind: ld.kind, min: ld.min, rpe: ld.rpe }); save(); closeSheet(); keepScroll(render); toast("Session logged"); break;
    case "health-edit": healthSheet(); break;
    case "health-save": B.ingestHealth({ date, sleep: $("#hSleep").value === "" ? undefined : +$("#hSleep").value * 60, hrv: $("#hHrv").value, rhr: $("#hRhr").value }, "manual"); closeSheet(); keepScroll(render); toast("Saved"); break;
    case "health-pull": B.pullHealth().then((n) => { render(); toast(`Synced ${n} day${n === 1 ? "" : "s"}`); }).catch((e) => toast(`Sync failed: ${e.message}`)); break;
    case "recap": shareRecap(); break;
    case "pick-ex": pickEx = v; keepScroll(render); break;
    case "preset": askQ = v; keepScroll(render); break;
    case "ask": askClaude(false); break;
    case "ask-copy": askClaude(true); break;
    case "hist": histSheet(el.dataset.id); break;
    case "hist-del": confirmSheet("Delete this workout?", "This can't be undone.", "Delete", () => { D.sessions = D.sessions.filter((s) => s.id !== el.dataset.id); save(); render(); toast("Deleted"); }); break;
    case "toggle": D.settings[v] = !D.settings[v]; save(); keepScroll(render); break;
    case "cycle-now": D.settings.cycleStart = iso(mondayOf(new Date())); save(); render(); toast("New cycle starts this week"); break;
    case "plan-edit": planSheet(); break;
    case "plan-save": try { const p = JSON.parse($("#planTxt").value); if (!p.sessions || !p.week || !p.cycle || !p.rules) throw new Error("it's missing sessions, week, cycle or rules"); D.planOverride = p; save(); closeSheet(); render(); toast("Plan saved"); } catch (e) { toast(`Not saved: ${e.message}`); } break;
    case "plan-reset": confirmSheet("Use the default plan?", "Your edited plan gets replaced by the one in the app's code.", "Reset plan", () => { D.planOverride = null; save(); render(); }); break;
    case "export": exportData(); break;
    case "wipe": confirmSheet("Erase everything?", "All workouts, check-ins and settings on this phone get deleted. Export a backup first.", "Erase", () => { wipe(); render(); toast("Erased"); }); break;
    case "close": closeSheet(); break;
  }
});
document.addEventListener("change", async (ev) => {
  const t = ev.target, D = get(), a = t.dataset.act;
  if (a === "cycle-date" && t.value) { D.settings.cycleStart = t.value; save(); toast("Cycle date saved"); }
  if (a === "bar" && +t.value > 0) { D.settings.bar = +t.value; save(); toast("Bar weight saved"); }
  if (a === "plates-own") { const p = t.value.split(/[,\s]+/).map(Number).filter((x) => x > 0); if (p.length) { D.settings.plates = p; save(); toast("Plates saved"); } }
  if (a === "health-url") { D.settings.healthUrl = t.value.trim(); save(); toast(t.value ? "Sync address saved" : "Sync off"); }
  if (a === "import" && t.files[0]) { try { const j = JSON.parse(await t.files[0].text()); const d = j.data || j; if (!Array.isArray(d.sessions)) throw 0; replaceAll(d); render(); toast(`Imported ${d.sessions.length} workouts`); } catch { toast("That file isn't a Rep backup"); } }
});
document.addEventListener("input", (ev) => {
  const t = ev.target, a = t.dataset.act;
  if (a === "ci-level") { ci.level = +t.value; const n = $("#ciNum"), v = L.soreVerdict(ci.level); n.textContent = ci.level; n.style.color = TONE[v.tone === "good" ? "ready" : v.tone === "watch" ? "steady" : "low"]; reSheet("#ciDyn", ciDyn()); }
  if (a === "ld-rpe") { ld.rpe = +t.value; const h = t.closest("#ldBody").querySelectorAll(".sec .num")[0]; if (h) h.textContent = `${ld.rpe}/10`; }
  if (t.id === "askQ") askQ = t.value;
  if (a === "about") { get().settings.about = t.value; saveSoon(); }
});
document.addEventListener("keydown", (ev) => { if ((ev.key === " " || ev.key === "Enter") && ev.target.dataset?.act === "rtick") { ev.preventDefault(); ev.target.click(); } });

// coming back to the app: new day, timers, wake lock, Health pull
let lastDay = iso();
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  wake(view === "workout"); if (rest.end && $("#rest").classList.contains("on")) restTick();
  if (get().settings.healthUrl) B.pullHealth().then(() => { if (!["workout"].includes(view)) keepScroll(render); }).catch(() => {});
  if (iso() !== lastDay) { lastDay = iso(); if (view !== "workout") render(); }
});
if (get().settings.healthUrl) B.pullHealth().then(() => view !== "workout" && keepScroll(render)).catch(() => {});

route();
