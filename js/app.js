// Rep · screens + interactions.
// Program: plan.js · storage: store.js · training logic: logic.js · body/health: body.js · photos: photos.js
import { get, save, plan, iso, parse, uid, replaceAll, wipe, mondayOf } from "./store.js";
import * as L from "./logic.js";
import * as B from "./body.js";
import * as Ph from "./photos.js";
import { lineChart } from "./chart.js";
import { FRONT, BACK, FRONT_VB, BACK_VB } from "./anatomy.js";
import { EXERCISES, GROUP_OF } from "./exercises.js";
import * as Sync from "./sync.js";
import * as Learn from "./learn.js";
import * as Snd from "./sound.js";

const VERSION = "8.21.0";
const $ = (s, r = document) => r.querySelector(s);
const app = $("#app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// Date labels. Building a formatter is slow on iPhone, so each set of options gets one, reused.
const FMTS = new Map();
const fmt = (d, o = { weekday: "long", month: "short", day: "numeric" }) => { const k = JSON.stringify(o); let f = FMTS.get(k); if (!f) FMTS.set(k, (f = new Intl.DateTimeFormat(undefined, o))); return f.format(parse(d)); };
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, "0")}`;
const BAND = { ready: "fresh", steady: "steady", low: "drained" };
const toneOf = (p) => BAND[B.recTone(p)];
const COL = { fresh: "var(--fresh)", steady: "var(--steady)", drained: "var(--drained)" };
const I = {
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`,
  chev: `<svg width="9" height="15" viewBox="0 0 10 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 2l6 6-6 6"/></svg>`,
  gear: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>`,
  x: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>`,
  back: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>`,
  share: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M8 10H6.5A1.5 1.5 0 0 0 5 11.5v8A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-8a1.5 1.5 0 0 0-1.5-1.5H16"/></svg>`,
  cal: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>`,
};

// ── readiness field: the background is the data ──────
const FIELD = {
  fresh: ["#1fbf9a", "#1f5f8c", "#2a3f9c", "30s"],
  steady: ["#e0a238", "#a0562b", "#4a3a8c", "40s"],
  drained: ["#e0485f", "#7a2c5e", "#2d2a6e", "60s"],
  none: ["#6b7fd7", "#2c3a8c", "#3a2a6e", "45s"],
};
function setField(key) { const f = FIELD[key] || FIELD.none, [a, b, c, s] = f, r = document.documentElement.style; r.setProperty("--g1", a); r.setProperty("--g2", b); r.setProperty("--g3", c); r.setProperty("--gs", s); try { localStorage.setItem("rep.field", JSON.stringify(f)); } catch (e) {} }

// ── router ───────────────────────────────────────────
let view = "today", arg = "";
const FOCUS = ["workout", "routine", "settings", "history", "library", "builder", "edit", "watch", "install", "widget", "score"];
const TABS = ["today", "body", "progress", "coach"];
let navDir = "";
// The four score pages are one pager: moving between them replaces the page instead of adding history,
// so Back always returns to where you opened them from. Swiping sideways pages through them like the tabs.
const SCORES = ["sleep", "recovery", "strain", "energy"];
function scoreGo(k) { const a = SCORES.indexOf(arg || "recovery"), b = SCORES.indexOf(k); if (a === b) return; navDir = b > a ? "next" : "prev"; location.replace(`#score/${k}`); }
const pager = () => view === "score" ? { list: SCORES, i: SCORES.indexOf(arg || "recovery"), go: scoreGo } : { list: TABS, i: TABS.indexOf(view), go: (k) => (location.hash = k) };
function route() {
  const was = view;
  [view, arg = ""] = (location.hash.slice(1) || "today").split("/");
  if (rf && (view !== "routine" || arg !== rf.key)) { clearInterval(rf.timer); rf = null; }
  if (view === "gaffer") view = "coach";
  $("#scrim")?.remove();
  if (view === "workout" && !get().active) { location.hash = "today"; return; }
  // which way the new page slides in: tabs left/right by position, detail pages push in from the right
  if (!navDir && was !== view) {
    const a = TABS.indexOf(was), b = TABS.indexOf(view);
    navDir = a >= 0 && b >= 0 ? (b > a ? "next" : "prev") : FOCUS.includes(view) && !FOCUS.includes(was) ? "next" : !FOCUS.includes(view) && FOCUS.includes(was) ? "prev" : "";
  }
  document.body.classList.toggle("focus", FOCUS.includes(view));
  document.body.classList.remove("tuck"); document.body.dataset.view = view;
  const ti = TABS.indexOf(view), tabs = $("#tabs");
  tabs.classList.toggle("none", ti < 0); if (ti >= 0) tabs.style.setProperty("--i", ti);
  tabs.querySelectorAll("a").forEach((a) => a.setAttribute("aria-current", a.dataset.tab === view ? "page" : "false"));
  if (view !== "workout") logDock.classList.remove("on");
  if (rest.on) { if (view === "workout" && rest.fired) stopRest(); restCard(); }
  render(); scrollTo(0, 0); lastY = 0; wake(view === "workout");
  app.classList.remove("in-up", "in-l", "in-r", "drag", "snap"); app.style.transform = app.style.opacity = "";
  if (!calm() && !document.body.classList.contains("boot")) { void app.offsetWidth; app.classList.add(navDir === "next" ? "in-r" : navDir === "prev" ? "in-l" : "in-up"); }
  navDir = "";
}
const VIEWS = {}, after = {};
let held = null; // the + or − button you're holding down (see keepHeld)
// still = a background refresh (sync, Watch data, coming back to the app): swap the content in place,
// without replaying count-ups, growing bars or chart traces, so it doesn't look like the app reloaded.
let lastSig = "";
const sig = () => { const D = get(); return JSON.stringify([view, arg, iso(), D.sessions.length, D.sessions.at(-1)?.id, D.health, D.schedule, D.notes, D.seenNotes, D.checkins.length, D.loads.length, (D.weights || []).length, D.settings.games, !!D.planOverride, !!D.active]); };
function render(still = false) {
  const r = B.readiness(); setField(r ? BAND[r.key] : "none");
  app.classList.toggle("still", still);
  keepHeld(app, () => (app.innerHTML = (VIEWS[view] || VIEWS.today)())); after[view]?.(); if (!still) countUp(app);
  lastSig = sig();
}
function softRefresh() {
  if (document.body.classList.contains("enter")) return void setTimeout(softRefresh, 1100); // don't interrupt the launch
  if (["workout", "edit"].includes(view) || $("#scrim") || G || scrub) return;
  if (document.activeElement?.matches?.("input, textarea, select")) return;
  if (sig() === lastSig) return;
  keepScroll(() => render(true));
}
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// No View Transitions here: they snapshot the whole screen, tab bar included, which made it flash between tabs.
addEventListener("hashchange", route);
function countUp(root) {
  if (calm()) return;
  root.querySelectorAll("[data-count]").forEach((el) => {
    const to = +el.dataset.count, t0 = performance.now(), d = 900;
    const step = (t) => { const k = Math.min(1, Math.max(0, (t - t0) / d)), e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(to * e); if (k < 1) requestAnimationFrame(step); };
    el.textContent = 0; requestAnimationFrame(step);
  });
}

// ── TODAY ────────────────────────────────────────────
// ── TODAY: your day as a timeline ────────────────────
// Morning routine, the lift, practices and games from your calendar, and the before-bed routine, in time order.
const hhmm = (t) => { const [h, m] = String(t || "").split(":").map(Number); return Number.isFinite(h) ? h * 60 + (m || 0) : null; };
// "10:15 PM" as 10:15 over a small PM, so long times fit the 46px column beside the dot
const nodeTime = (mins) => { const t = clockOf(mins).replace(/:00/, ""), m = t.match(/^(.*?)\s*([AaPp]\.?[Mm]\.?)$/); return m ? `${m[1]}<small>${m[2]}</small>` : t; };
const clockOf = (mins) => { const d = new Date(); d.setHours(Math.floor(mins / 60), mins % 60, 0, 0); return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); };
const nowMins = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
// the last lift saved on a day the plan has no lift (a "Train anyway" or different workout)
// the lift you actually logged on a day, whichever workout it was. Today follows it: a switched workout shows as what you did, and done.
const liftOn = (date) => get().sessions.filter((q) => q.date === date && q.kind === "lift").pop() || null;
function dayNodes(date) {
  const P = plan(), day = L.dayPlan(date), s = get().settings, R = s.reminders || {}, nodes = [];
  const checksDone = (key) => { const S = P.sessions[key]; return S ? (get().checks[`${date}:${key}`] || []).length >= S.ex.length : false; };
  if (day.am && P.sessions[day.am]) nodes.push({ kind: "routine", key: day.am, at: hhmm(s.morningAt || "07:00"), label: "Morning", done: checksDone(day.am) });
  const S = day.lift ? P.sessions[day.lift] : null;
  const liftAt = day.weekend ? hhmm("11:00") : hhmm(R.lift || "15:30");
  const did = liftOn(date);
  if (S && S.kind !== "lift") nodes.push({ kind: "session", key: day.lift, at: liftAt, label: day.weekend ? "Today" : "After school", done: checksDone(day.lift) });
  // logged a lift today (the planned one or one you switched to, even on a rest day): the day shows what you did, completed
  if (did) nodes.push({ kind: "lift", key: did.key, sid: did.id, at: liftAt + (S && S.kind !== "lift" ? 1 : 0), label: day.weekend ? "Today" : "After school", done: true });
  else if (S?.kind === "lift") nodes.push({ kind: "lift", key: day.lift, at: liftAt, label: day.weekend ? "Today" : "After school", done: false });
  else if (!S && day.weekend && day.games == null) nodes.push({ kind: "games", at: liftAt, label: "Weekend" });
  else if (!S && !(date === iso() && get().active)) nodes.push({ kind: "rest", at: liftAt, label: day.weekend ? "Today" : "After school", done: checksDone("recovery") }); // a workout in progress replaces "Rest day" (its banner sits above)
  const evs = eventsOn(date), logged = get().loads.filter((l) => l.date === date);
  if (evs.length) evs.forEach((ev) => { const t = new Date(ev.start); nodes.push({ kind: "event", ev, at: t.getHours() * 60 + t.getMinutes(), label: ev.kind === "game" ? "Game" : "Practice", done: logged.some((l) => l.ev === ev.id) }); });
  else if (day.night && !/^(free|off|rest|nothing)/i.test(day.night)) nodes.push({ kind: "event", at: hhmm("19:00"), label: "Tonight", title: day.night, done: logged.length > 0, loose: true });
  const bed = (hhmm(R.bed || "21:45") ?? 1305) + 30;
  nodes.push({ kind: "routine", key: "nightly", at: bed, label: "Before bed", done: checksDone("nightly") });
  return nodes.sort((a, b) => a.at - b.at);
}
// the part of the lift card that changes with Full session / Short on time
function liftMins(w) { return Math.max(15, Math.round(w.ex.reduce((t, e) => t + e.sets.length * ((e.rest || 60) + 40), 0) / 60 / 5) * 5); }
function liftRowHTML(e, k) {
  const lastTop = e.prev ? Math.max(...e.prev.sets.map((q) => +q.w || 0)) : 0, up = e.target && lastTop ? e.target - lastTop : 0;
  // the tray says "tap me", so a row opens how to do the lift
  return `<li style="--k:${k}" data-id="${esc(e.id)}" data-act="ex-info" data-v="${esc(e.id)}" role="button" tabindex="0"><span class="nm">${esc(e.name)}</span><span class="wt plate">${up > 0 ? `<i class="upd" aria-label="up ${up} lb">+${up}</i>` : ""}${e.target ? `${e.target}<small>lb</small>` : ""}</span><span class="sc plate">${e.sets.length}×${repsTxt(e)}</span></li>`;
}
// `mid` (the length switch and Start) sits right under the headline, so the day's main action is above the fold; the lifts follow as reference.
function liftBodyHTML(w, phase, mid = "") {
  return `<p class="meta">${w.ex.length} lifts, about ${liftMins(w)} min.${phase ? ` ${esc(phase)}.` : ""}</p>${mid}<ul class="lifts">${w.ex.map(liftRowHTML).join("")}</ul><div class="notes">${w.notes.map(noteHTML).join("")}</div>`;
}
// after the lift is logged, the card shows what you did (top set per lift, with a mark on new bests) instead of the plan
function doneBodyHTML(sess) {
  const ex = sess.ex.filter((e) => e.log !== false).map((e) => {
    const sets = e.sets.filter((x) => x.done && (x.w > 0 || x.r > 0)); if (!sets.length) return null;
    const top = sets.reduce((a, x) => (L.e1rm(x.w, x.r) > L.e1rm(a.w, a.r) ? x : a));
    const before = L.exerciseHistory(e.id).filter((h) => h.date < sess.date), best = before.length && L.e1rm(top.w, top.r) > Math.max(...before.map((h) => h.e1rm));
    const rs = sets.map((x) => +x.r || 0), reps = Math.min(...rs) === Math.max(...rs) ? rs[0] : `${Math.min(...rs)}-${Math.max(...rs)}`;
    return { id: e.id, name: e.name, top, best, n: sets.length, reps };
  }).filter(Boolean);
  const sets = ex.reduce((t, e) => t + e.n, 0), bests = ex.filter((e) => e.best).length;
  return `<p class="meta">${ex.length} lifts, ${sets} sets logged.${bests ? ` ${bests === 1 ? "1 new best" : `${bests} new bests`}.` : ""}</p><ul class="lifts">${ex.map((e, k) => `<li style="--k:${k}" data-id="${esc(e.id)}"><span class="nm">${esc(e.name)}</span><span class="wt plate">${e.best ? `<i class="upd" aria-label="new best">Best</i>` : ""}${e.top.w > 0 ? `${e.top.w}<small>lb</small>` : ""}</span><span class="sc plate">${e.n}×${e.reps}</span></li>`).join("")}</ul>`;
}
// Full session / Short on time: change the list in place. Dropped lifts fold away, new ones open up, the rest stay put.
function setLen(full) {
  const D = get(); if (D.settings.fullDay === full) return;
  D.settings.fullDay = full; save();
  const card = $(".liftcard"), date = iso(), day = L.dayPlan(date);
  if (!card || !day.lift) return keepScroll(render);
  const cyc = L.cycleInfo(date), r = B.readiness(date);
  const w = L.buildWorkout(day.lift, { date, full, ready: r?.score }), phase = `${L.PHASE[cyc.phase].label} week, ${cyc.week} of ${cyc.of}`;
  const seg = card.querySelector(".seg.sl"); seg.style.setProperty("--i", full ? 0 : 1);
  seg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.v === "1") === full)));
  const tmp = document.createElement("div"); tmp.innerHTML = liftBodyHTML(w, phase);
  const ul = card.querySelector(".lifts"), nu = tmp.querySelector(".lifts");
  const meta = card.querySelector(".meta"), notes = card.querySelector(".notes");
  const nmeta = tmp.querySelector(".meta"); meta.replaceWith(nmeta); notes.replaceWith(tmp.querySelector(".notes"));
  const keep = new Set([...nu.children].map((li) => li.dataset.id)), had = new Map([...ul.children].map((li) => [li.dataset.id, li]));
  const still = calm(), T = 340, ease = "cubic-bezier(.2,.8,.2,1)";
  const fold = (li) => { const h = li.offsetHeight; li.style.overflow = "hidden"; const a = li.animate([{ height: h + "px", opacity: 1, marginBottom: "0px", transform: "none" }, { height: "0px", opacity: 0, paddingTop: "0px", paddingBottom: "0px", marginTop: "0px", marginBottom: "-6px", transform: "translateX(-14px)" }], { duration: T, easing: ease, fill: "forwards" }); a.onfinish = () => li.remove(); };
  const open = (li, k) => { li.style.overflow = "hidden"; const h = li.offsetHeight; li.animate([{ height: "0px", opacity: 0, paddingTop: "0px", paddingBottom: "0px", marginBottom: "-6px", transform: "translateX(14px)" }, { height: h + "px", opacity: 1, marginBottom: "0px", transform: "none" }], { duration: T, delay: k * 40, easing: ease, fill: "backwards" }).onfinish = () => (li.style.overflow = ""); };
  // walk the new order: reuse rows that stay (their numbers may change), insert new ones, fold the rest
  let at = null, added = 0;
  for (const li of [...nu.children]) {
    const old = had.get(li.dataset.id);
    if (old) { old.innerHTML = li.innerHTML; old.style.setProperty("--k", li.style.getPropertyValue("--k")); had.delete(li.dataset.id); at = old; }
    else { at ? at.after(li) : ul.prepend(li); at = li; if (!still) open(li, added++); }
  }
  for (const li of had.values()) still ? li.remove() : fold(li);
  // the new count and length fade up with the rows instead of snapping
  if (!still) nmeta.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 160, easing: ease });
  haptic?.();
}
function nodeHTML(n, date, ctx) {
  const P = plan(), s = get().settings, isToday = date === iso();
  const head = (title, sub) => `<div class="nk">${esc(n.label)}</div><div class="nt">${esc(title)}</div>${sub ? `<div class="ns">${sub}</div>` : ""}`;
  if (n.kind === "lift") {
    const logged = n.done && (get().sessions.find((q) => q.id === n.sid) || liftOn(date));
    if ((!isToday || ctx.compact) && logged) { const ex = logged.ex.filter((e) => e.log !== false && e.sets.some((x) => x.done)); return head(logged.title, `${ex.reduce((t, e) => t + e.sets.filter((x) => x.done).length, 0)} sets logged`) + `<ul class="lifts">${ex.map((e) => `<li><span class="nm">${esc(e.name)}</span><span></span><span class="sc plate">${e.sets.filter((x) => x.done).length}×${e.sets.filter((x) => x.done).map((x) => x.r).join(",")}</span></li>`).join("")}</ul>`; }
    if (!isToday || ctx.compact) { const S = P.sessions[n.key]; if (!S) return head("Lift", ""); return head(S.title, `${S.ex.filter((e) => e.sets).length} lifts`) + `<ul class="lifts">${S.ex.filter((e) => e.sets).map((e) => `<li><span class="nm">${esc(e.name)}</span><span></span><span class="sc plate">${e.sets}×${repsTxt(e)}</span></li>`).join("")}</ul>`; }
    // today's lift breaks out of the timeline column: the label stays on the line, the card gets the full width
    if (logged) return `<div class="nk"><span class="stamp">Completed</span></div><!--card--><div class="liftcard">${mastHTML(logged.title || P.sessions[n.key]?.title || "Lift")}${doneBodyHTML(logged)}
      <button class="link" data-act="checkin" data-key="${n.key}">Log another session</button><button class="link" data-act="other-workouts">Do a different workout</button></div>`;
    return `<div class="nk">${n.done ? `<span class="stamp">Done today</span>` : esc(n.label)}</div><!--card--><div class="liftcard">${mastHTML(ctx.w.title)}${liftBodyHTML(ctx.w, ctx.phase, `
      <div class="seg glass pill sl" role="group" aria-label="Session length" style="--i:${s.fullDay ? 0 : 1}"><button data-act="len" data-v="1" aria-pressed="${s.fullDay}">Full session</button><button data-act="len" data-v="0" aria-pressed="${!s.fullDay}">Short on time</button></div>
      <button class="btn chalk block" data-act="checkin" data-key="${n.key}">${n.done ? "Log another session" : "Start workout"}</button>`)}
      <button class="link" data-act="other-workouts">Do a different workout</button></div>`;
  }
  if (n.kind === "session") { const S = P.sessions[n.key]; return head(S.title, esc(S.sub || "")) + (isToday ? `<button class="btn block" data-act="open-routine" data-key="${n.key}" style="margin-top:12px">Open ${esc(S.title.toLowerCase())}</button>` : ""); }
  if (n.kind === "rest") return `<div class="nk">${esc(n.label)}</div>${isToday && !ctx.compact ? mastHTML("Rest day") : `<div class="nt">Rest day</div>`}<p class="meta">No lift today. Recovery is when the muscle actually gets built.</p>${isToday && !ctx.compact ? `<button class="btn block" data-act="open-routine" data-key="recovery" style="margin-top:12px">Easy recovery routine</button><button class="link" data-act="other-workouts">Train anyway</button>` : ""}`;
  if (n.kind === "games") return `<div class="nk">Weekend</div><div class="nt">How many games?</div><p class="meta">Pick above and the day's session appears here.</p>`;
  if (n.kind === "routine") {
    const S = P.sessions[n.key]; if (!S) return "";
    const t = (get().checks[`${date}:${n.key}`] || []).length;
    return `<button class="nrow" data-act="open-routine" data-key="${n.key}">${head(S.title, `${t} of ${S.ex.length} done`)}<span class="chev">${I.chev}</span></button>${isToday && n.label === "Morning" && !t ? `<button class="link" data-act="am-swap">Switch morning workout</button>` : ""}`;
  }
  if (n.kind === "event") {
    const ev = n.ev, lg = get().loads.filter((l) => l.date === date).find((l) => (ev ? l.ev === ev.id : true));
    const title = ev ? ev.title || n.label : n.title, sub = lg ? `Logged ${lg.min} min at ${lg.rpe}/10 effort` : isToday ? "Log it afterwards so recovery counts it" : "";
    return isToday ? `<button class="nrow" data-act="load-log"${ev ? ` data-ev="${esc(ev.id)}"` : ""}>${head(title, esc(sub))}<span class="chev">${I.chev}</span></button>` : head(title, esc(sub));
  }
  return "";
}
function timelineHTML(date, ctx = {}) {
  const nodes = dayNodes(date), isToday = date === iso(), now = nowMins();
  // the next thing still to do today gets the glowing dot
  const next = isToday ? nodes.find((n) => !n.done && n.at + 90 >= now) : null;
  return `<ol class="day">${nodes.map((n, k) => {
    const state = n.done ? "done" : n === next ? "now" : isToday && n.at + 90 < now && n.kind !== "lift" ? "past" : "";
    return `<li class="node n-${n.kind} ${state}" style="--k:${k}"><time class="plate">${n.loose ? "Night" : nodeTime(n.at)}</time><span class="dot" aria-hidden="true">${n.done ? I.check : ""}</span>${(() => { const [a, b] = nodeHTML(n, date, ctx).split("<!--card-->"); return `<div class="nb">${a}</div>${b ?? ""}`; })()}</li>`;
  }).join("")}</ol>`;
}

VIEWS.today = () => {
  const P = plan(), date = iso(), day = L.dayPlan(date), cyc = L.cycleInfo(date), s = get().settings;
  if (day.weekend && day.games == null) { const g = eventsOn(date).filter((e) => e.kind === "game").length; if (g) { s.games[L.weekendKey(date)] = Math.min(2, g); save(); return VIEWS.today(); } }
  const r = B.readiness(date), h = B.healthOn(date) || {}, ck = get().checkins.filter((c) => c.date === date).pop();
  digest(date, day);
  let x = `<header class="top slim"><div class="date">${esc(fmt(date, { weekday: "long", month: "long", day: "numeric" }))}</div><a class="orb glass" href="#settings" aria-label="Settings">${I.gear}</a></header>${weekStrip(date)}${date === iso() ? streakLine(date) : ""}`;
  if (!standalone() && /iPhone|iPad|iPod/.test(navigator.userAgent) && !s.installSeen) x += `<a class="glass installcue" href="#install">${I.share}<span class="grow"><span class="t">Put Rep on your Home Screen</span><br><span class="s">Full screen, works offline, and gets reminders</span></span><span class="chev">${I.chev}</span></a>`;
  const act = get().active;
  if (act) x += `<button class="glass r" data-act="resume" style="margin-bottom:14px;border-radius:24px"><span class="pip lift"></span><span class="grow"><span class="t">${esc(act.title)} is in progress</span><br><span class="s">${act.ex.reduce((a, e) => a + e.sets.filter((q) => q.done).length, 0)} sets done. Tap to pick up where you left off.</span></span><span class="chev">${I.chev}</span></button>`;
  if (day.weekend) x += `<div class="seg glass pill" role="group" aria-label="Games this weekend" style="margin-bottom:14px">${[0, 1, 2].map((g) => `<button data-act="games" data-v="${g}" aria-pressed="${day.games === g}">${esc(P.weekend[g].label)}</button>`).join("")}</div>`;
  const S = day.lift ? P.sessions[day.lift] : null;
  x += miniRings(date); // the four scores up top, small; each opens its own page
  // Atlas, in one line: just the headline of today's read; the rest lives on the Atlas tab
  { const [lead] = leadSplit(todayRead(r).text); x += `<a class="coachline top" href="#coach" aria-label="Atlas: ${esc(lead)}"><span class="breath" aria-hidden="true"></span><p><span class="who">Atlas</span>${esc(lead)}</p><span class="chev">${I.chev}</span></a>`; }
  const ctx = { phase: `${L.PHASE[cyc.phase].label} week, ${cyc.week} of ${cyc.of}`, w: S?.kind === "lift" ? L.buildWorkout(day.lift, { date, full: s.fullDay, ready: r?.score }) : null };
  x += timelineHTML(date, ctx);

  x += forecastHTML(date, ctx.w);
  return x;
};
// what the Watch numbers predict: how strong you'll be today, and tomorrow's readiness with usual vs target sleep
function forecastHTML(date, w) {
  // once today's lift is logged, a guess at how strong you'll be today is old news
  const st = get().sessions.some((q) => q.date === date && q.ex?.some((e) => e.log !== false && e.sets.some((x) => x.done))) ? null : L.strengthToday(date), tm = B.tomorrow(date); if (!st && !tm) return "";
  const pct = st ? Math.round(st.pct * 100) : 0, hm2 = (m) => B.hm(m).replace(" ", "");
  const main = w?.ex.find((e) => e.target && e.log !== false), pr = main ? L.predictReps(main, main.target, 0, date) : null;
  return `<button class="fcast" data-act="ready-detail">
    ${st ? `<div><span class="fk">Today</span><b class="plate ${pct > 0 ? "tx-fresh" : pct < -2 ? "tx-steady" : ""}">${pct > 0 ? "+" : ""}${pct}%</b><span class="fs">strength vs your usual${pr != null ? `. ${esc(main.name)}: about ${pr} reps at ${main.target}` : ""}</span></div>` : ""}
    ${tm ? `<div><span class="fk">Tomorrow</span><b class="plate">${tm.usual.score}${tm.best.score > tm.usual.score ? `<i>→</i>${tm.best.score}` : ""}</b><span class="fs">${tm.best.score > tm.usual.score ? `on your usual ${hm2(tm.usualMin)} of sleep, or with ${hm2(tm.targetMin)}` : `recovery if you sleep like usual`}</span></div>` : ""}
  </button>`;
}
// HRV and sleep only mean something next to your own normal: "+9 vs normal" says more than "71"
function hrvVs(h, date) {
  if (!h.hrv) return "HRV"; const b = B.baseline("hrv", date); if (!b) return "HRV";
  const d = Math.round(h.hrv - b), pct = d / b; return `<span class="${pct > 0.05 ? "tx-fresh" : pct < -0.12 ? "tx-drained" : pct < -0.05 ? "tx-steady" : ""}">HRV ${d > 0 ? "+" : ""}${d}</span>`;
}
function sleepVs(h) {
  if (!h.sleep) return "sleep"; const t = plan().rules.sleepTarget || 8, d = h.sleep / 60 - t;
  return d >= -0.25 ? `<span class="tx-fresh">sleep</span>` : `<span class="${d < -1 ? "tx-drained" : "tx-steady"}">${B.shortBy(-d)}</span>`;
}
// Switch today's morning routine, with the one you missed yesterday at the top
function amSwap() {
  const P = plan(), today = iso(), y = new Date(); y.setDate(y.getDate() - 1); const yd = iso(y);
  const cur = L.dayPlan(today).am, yk = L.dayPlan(yd).am;
  const missed = yk && P.sessions[yk] && (get().checks[`${yd}:${yk}`] || []).length < P.sessions[yk].ex.length ? yk : null;
  const rows = Object.entries(P.sessions).filter(([k, S2]) => S2.kind !== "lift" && k !== "nightly" && k !== cur && (/morning/i.test(S2.sub || "") || k === "recovery"))
    .sort(([a], [b]) => (b === missed) - (a === missed));
  const row = ([k, S2]) => `<button class="r" data-act="am-set" data-key="${k}"><span class="pip"></span><span class="grow"><span class="t">${esc(S2.title)}</span><br><span class="s">${k === missed ? "You missed this yesterday" : esc(S2.sub || "")}</span></span><span class="chev">${I.chev}</span></button>`;
  const base = P.week[parse(today).getDay()]?.am;
  sheet(`<h2 style="font-size:28px;margin-bottom:4px">Morning workout</h2><p class="fog sm" style="margin-bottom:10px">Today is ${esc(P.sessions[cur]?.title || "open")}. Pick another for this morning only.</p>
    <div class="list">${rows.map(row).join("")}</div>${get().settings.amPick?.[today] && base ? `<div class="stack"><button class="btn ghost block" data-act="am-set" data-key="">Back to ${esc(P.sessions[base]?.title || "the plan")}</button></div>` : ""}`);
}
function otherWorkouts() {
  const P = plan(), day = L.dayPlan(iso());
  const rows = Object.entries(P.sessions).filter(([k]) => k !== day.lift && k !== "nightly");
  const row = ([k, S2]) => `<button class="r" data-act="${S2.kind === "lift" ? "checkin" : "open-routine"}" data-key="${k}"><span class="pip ${S2.kind === "lift" ? "lift" : ""}"></span><span class="grow"><span class="t">${esc(S2.title)}</span><br><span class="s">${esc(S2.sub || "")}</span></span><span class="chev">${I.chev}</span></button>`;
  // lifts and routines apart, so the list reads as two short choices instead of one long one
  const group = (t, list) => list.length ? `<div class="sec">${t}</div><div class="list">${list.map(row).join("")}</div>` : "";
  sheet(`<h2 style="font-size:28px;margin-bottom:4px">Other workouts</h2><p class="fog sm" style="margin-bottom:10px">Swap today's plan for something else. Your week adjusts around it.</p>
    ${group("Lifts", rows.filter(([, S2]) => S2.kind === "lift"))}${group("Routines", rows.filter(([, S2]) => S2.kind !== "lift"))}
    <div class="stack"><button class="btn ghost block" data-act="plan-builder">Edit your plan</button></div>`);
}
// the headline is set word by word so the launch can stamp each word up from below
const mastHTML = (t) => `<h2 class="mast">${esc(t).split(" ").map((w, k) => `<span class="w" style="--k:${k}"><span>${w}</span></span>`).join(" ")}</h2>`;
// Monday to Sunday, like plates on a rack: a bar under lift days, a dot under routines, today stamped in chalk
// The streak as an open loop with a clear finish: how long it is, and exactly what keeps it going this week.
function streakLine(date) {
  const st = L.streak(date), wc = L.weekCount(date), left = Math.max(0, L.STREAK_NEED - wc);
  const more = left === 1 ? "One more lift" : `${left} more lifts`, s1 = left === 1 ? "s" : "";
  const t = !st ? (left ? `${more} this week start${s1} a streak.` : "")
    : left ? `${more} this week keep${s1} it going.` : "This week counts.";
  if (!st && !t) return "";
  return `<p class="streak${left ? "" : " done"}">${st ? `<b class="plate">${st}</b><span class="sw">-week streak.</span> ` : ""}<span class="fog">${t}</span></p>`;
}
function weekStrip(date) {
  const mon = mondayOf(parse(date)), P = plan(), lifted = new Set(L.lifts().map((q) => q.date));
  return `<nav class="week" aria-label="This week">${Array.from({ length: 7 }, (_, k) => {
    const d = new Date(mon); d.setDate(d.getDate() + k); const ds = iso(d), dp = L.dayPlan(ds), S = dp.lift ? P.sessions[dp.lift] : null;
    const kind = lifted.has(ds) ? "done" : S?.kind === "lift" ? "lift" : S || dp.am ? "routine" : "rest";
    return `<button class="wd ${kind} ${ds === date ? "today" : ds < date ? "past" : ""}" data-act="day" data-v="${ds}" style="--k:${k}" aria-label="${esc(fmt(ds))}: ${esc(lifted.has(ds) ? "lifted" : S ? S.title : "rest")}"><span class="l">${esc(fmt(ds, { weekday: "narrow" }))}</span><span class="n plate">${d.getDate()}</span><i></i></button>`;
  }).join("")}</nav>`;
}
function daySheet(ds) {
  const dp = L.dayPlan(ds), S = dp.lift ? plan().sessions[dp.lift] : null, logged = L.lifts().filter((q) => q.date === ds), isToday = ds === iso();
  sheet(`<div class="xs fog">${esc(fmt(ds, { weekday: "long", month: "long", day: "numeric" }))}</div><h2 style="font-size:30px;margin:2px 0 14px">${esc(isToday ? "Today" : logged.length ? "Lifted" : S ? S.title : "Rest day")}</h2>
    ${logged.length ? `<div class="list" style="margin-bottom:14px">${logged.map((q) => `<button class="r" data-act="hist" data-id="${q.id}"><span class="pip on"></span><span class="grow"><span class="t">${esc(q.title)}</span><br><span class="s">${q.ex.reduce((t, e) => t + e.sets.filter((z) => z.done).length, 0)} sets logged</span></span><span class="chev">${I.chev}</span></button>`).join("")}</div>` : ""}
    <div class="sheetday">${timelineHTML(ds, { compact: true })}</div>
    <div class="stack">${!logged.length && S?.kind === "lift" && !isToday ? `<button class="btn chalk block" data-act="checkin" data-key="${dp.lift}">Do this one today</button>` : ""}<button class="btn ghost block" data-act="close">Close</button></div>`);
}
// calendar events (synced by Claude) for a local date
function eventsOn(date) { return (get().schedule || []).filter((e) => iso(new Date(e.start)) === date).sort((a, b) => (a.start < b.start ? -1 : 1)); }
const timeOf = (t) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
function digest(date, day) {
  const D = get(), S = day.lift ? plan().sessions[day.lift] : null, ev = eventsOn(date)[0];
  const d = { date, lift: S?.kind === "lift" ? S.title : null, routine: day.am ? plan().sessions[day.am]?.title : null, event: ev ? { title: ev.title, start: ev.start } : null, reminders: D.settings.reminders || null };
  if (JSON.stringify(D.digest) !== JSON.stringify(d)) { D.digest = d; save(); }
}
function atlasLine(r) {
  const ins = L.insights(iso()), top = ins.find((n) => n.tone === "warn") || ins.find((n) => n.tone === "watch");
  const nt = (get().notes || []).find((n) => n.author !== "atlas" && !(get().seenNotes || []).includes(n.id));
  if (nt) return `${nt.author === "duet" ? "Claude Duet" : "Claude"} left you a note: ${nt.body}`;
  if (!r) return "Tell me how sore you are and how you slept, and I'll tell you how hard to go today.";
  const lifted = get().sessions.some((q) => q.date === iso() && q.ex?.some((e) => e.log !== false && e.sets.some((x) => x.done)));
  const base = lifted ? "Today's lift is done. Food and an on-time bedtime are what turn it into strength now." : r.key === "ready" ? "You're recovered. Today's a good day to push the top of your rep ranges." : r.key === "steady" ? "You're in decent shape. Do the plan as written and save PR attempts for a fresher day." : "Your body's still catching up. A short session or recovery will do more for you today than grinding.";
  return top ? `${base} One thing to watch: ${top.t.charAt(0).toLowerCase() + top.t.slice(1)}.` : base;
}
function routineRow(key, date, label) {
  const S = plan().sessions[key]; if (!S) return "";
  const t = (get().checks[`${date}:${key}`] || []).length, n = S.ex.length;
  return `<button class="r" data-act="open-routine" data-key="${key}"><span class="pip ${t >= n ? "on" : ""}"></span><span class="grow"><span class="s">${esc(label)}</span><br><span class="t">${esc(S.title)}</span></span><span class="count">${t}/${n}</span><span class="chev">${I.chev}</span></button>`;
}
const noteHTML = (n) => `<div class="note ${n.tone}"><div><b>${esc(n.t)}</b><p>${esc(n.d)}</p></div></div>`;

function readyDetail() {
  const r = B.readiness(); if (!r) return;
  sheet(`<div class="xs fog" style="text-align:center">Recovery today</div><div class="big plate" style="color:${COL[BAND[r.key]]}" data-count="${r.score}">${r.score}</div><h2 style="text-align:center;font-size:26px;margin-top:8px">${esc(r.t)}</h2><p class="fog" style="text-align:center;margin-top:4px">${esc(r.d)}</p>
    <div class="sec">What's behind it</div><div class="list">${r.parts.map((p) => `<div class="mrow"><span><b style="font-weight:600">${esc(p.k)}</b><br><span class="xs fog">${esc(p.d)}</span></span><span class="meter"><i style="width:${p.s ?? 0}%;background:${p.s == null ? "transparent" : COL[toneOf(p.s)]}"></i></span><span class="num sm" style="text-align:right">${esc(p.v)}</span></div>`).join("")}</div>
    ${(() => { const st = L.strengthToday(), tm = B.tomorrow(); if (!st && !tm) return ""; const pct = st ? Math.round(st.pct * 100) : 0;
      return `<div class="sec">What it predicts</div><dl class="meaning">
        ${st ? `<div><dt>Today: ${pct > 0 ? "+" : ""}${pct}% strength</dt><dd>${st.learned ? `Learned from your own ${st.n} lift days: on days like this you lift about ${Math.abs(pct)}% ${pct >= 0 ? "above" : "below"} your usual.` : `A starting guess for now. After 6 lift days with Watch data (you have ${st.n}), Rep learns how much readiness actually moves your lifts.`} Your workout's predicted reps use this.</dd></div>` : ""}
        ${tm ? `<div><dt>Tomorrow: ${tm.usual.score}${tm.best.score > tm.usual.score ? ` or ${tm.best.score}` : ""}</dt><dd>${tm.best.score > tm.usual.score ? `${tm.usual.score} if you sleep your usual ${B.hm(tm.usualMin)}. ${tm.best.score} (${esc(tm.best.t.toLowerCase())}) if you get ${B.hm(tm.targetMin)}.` : `Sleeping like you have been keeps you at ${tm.usual.score}, ${esc(tm.usual.t.toLowerCase())}.`} It assumes HRV drifts back toward your normal overnight.</dd></div>` : ""}
      </dl>`; })()}
    <p class="xs dim" style="margin-top:12px">Compared with your own last 3 weeks. It's a guide, not a diagnosis. If something hurts, that wins.</p>
    <div class="stack"><button class="btn block" data-act="close">Close</button></div>`);
}

// ── CHECK-IN ─────────────────────────────────────────
let ci = null;
function openCheckin(key) {
  const last = get().checkins.filter((c) => c.date === iso()).pop(), h = B.healthOn(iso());
  ci = { key, level: last?.level ?? 2, areas: last?.areas || [], flags: [], sleep: 7.5, needSleep: !h?.sleep };
  sheet(ciHTML());
}
const vTone = (v) => (v.tone === "good" ? "fresh" : v.tone === "watch" ? "steady" : "drained");
function ciHTML() {
  const P = plan(), S = ci.key ? P.sessions[ci.key] : null, v = L.soreVerdict(ci.level);
  if (ci.flags.length) return `<div class="stop"><div class="sign">!</div><h2>Skip lifting today</h2><p class="fog" style="margin:8px 0">${esc(ci.flags.join(", "))}</p><p>Tell a parent and your physical therapist. Dark urine, big swelling or weakness means getting checked today.</p>
    <div class="stack"><button class="btn chalk block" data-act="ci-go" data-v="recovery">Gentle recovery only</button><button class="btn ghost block" data-act="ci-flag-clear">I tapped that by mistake</button></div></div>`;
  return `<h2 style="text-align:center;font-size:28px">How sore are you?</h2>${S ? `<p class="fog sm" style="text-align:center;margin-top:4px">Before ${esc(S.title)}</p>` : ""}
    <div class="big plate" id="ciNum" style="color:${COL[vTone(v)]};margin-top:12px">${ci.level}</div>
    <input type="range" min="0" max="10" step="1" value="${ci.level}" data-act="ci-level" aria-label="Soreness from 0 to 10"><div class="scale"><span>0, fresh</span><span>10, wrecked</span></div>
    <div class="sec">Where</div><div class="chips">${["legs", "upper", "core"].map((a) => `<button class="chip" data-act="ci-area" data-v="${a}" aria-pressed="${ci.areas.includes(a)}">${a[0].toUpperCase() + a.slice(1)}</button>`).join("")}</div>
    ${ci.needSleep ? `<div class="sec">Sleep last night</div><div class="stepper"><button data-act="ci-sleep" data-v="-0.5" aria-label="Less sleep">−</button><span class="plate" style="font-size:40px;min-width:130px;text-align:center" id="ciSleep">${ci.sleep.toFixed(1)}h</span><button data-act="ci-sleep" data-v="0.5" aria-label="More sleep">+</button></div>` : ""}
    <div id="ciDyn">${ciDyn()}</div>
    <details style="margin-top:14px"><summary class="fog sm" style="min-height:44px;display:flex;align-items:center">Something feel wrong?</summary><div class="list">${P.redFlags.map((f, i) => `<button class="r" data-act="ci-flag" data-v="${i}"><span class="grow">${esc(f)}</span></button>`).join("")}</div></details>`;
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
  const head = `<div style="margin-top:16px">${r ? noteHTML({ tone: BAND[r.key], t: `Recovery ${r.score}: ${r.t}`, d: low ? "A short session or recovery will serve you better today." : v.d }) : noteHTML(v)}</div>`;
  if (!S) return `${head}<div class="stack"><button class="btn chalk block" data-act="ci-save">Save check-in</button></div>`;
  return `${head}<div class="stack">${low
    ? `<button class="btn chalk block" data-act="ci-go" data-v="recovery">Do recovery instead</button><button class="btn block" data-act="ci-go" data-v="minimum">20 min minimum session</button><button class="btn ghost block" data-act="ci-go" data-v="${ci.key}">Train anyway, auto-adjusted</button>`
    : `<button class="btn chalk block" data-act="ci-go" data-v="${ci.key}">Start ${esc(S.title)}</button>${mid && ci.key !== "minimum" ? `<button class="btn block" data-act="ci-go" data-v="minimum">20 min minimum session</button>` : ""}`}</div>`;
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
// Mid-set you only need: which lift, the weight × reps for this set, which set you're on, the plates to load, and the
// button that logs it. So that's all the screen shows. Everything you touch and everything Atlas says lives in one dock
// by your thumb (see THE DOCK). Tap the title for the whole workout (up next, done). Add a set, swap, plates and how-to stay under •••.
const setsDone = (a) => a.ex.reduce((t, e) => t + e.sets.filter((q) => q.done).length, 0);
const setsAll = (a) => a.ex.reduce((t, e) => t + e.sets.length, 0);
function focusIndex(a) {
  const open = (i) => a.ex[i] && !a.ex[i].sets.every((q) => q.done);
  return a.focus != null && open(a.focus) ? a.focus : a.ex.findIndex((e, i) => open(i));
}
// a superset is the exercise plus its partner; both stay on screen together
function focusGroup(a, f) { if (f < 0) return []; if (a.ex[f].ss && a.ex[f + 1]) return [f, f + 1]; if (a.ex[f - 1]?.ss) return [f - 1, f]; return [f]; }
// plates, drawn: each one is a slab with its weight stamped on it, heaviest first (that's the order you load them)
const plateTone = (p) => ({ 45: "p45", 35: "p35", 25: "p25", 10: "p10", 5: "p5", 2.5: "p2" })[p] || "pX";
const plateGlyphs = (side) => side.length ? `<span class="pgs">${side.map((p) => `<i class="pg ${plateTone(p)}">${p}</i>`).join("")}</span>` : `<span class="fog sm">Empty bar</span>`;
// Rep ranges read with an en dash (6–10), the typographic range mark.
const repsTxt = (e) => esc(String(e.reps).replace(/\s/g, "").replace(/(\d)-(\d)/g, "$1–$2"));
// a bodyweight lift: flagged bw in the library, or every set last time was logged without a weight. Its empty weight reads BW, not "?".
const bwLift = (e) => !e.bar && !!(e.bw || EXERCISES[e.id]?.bw || (e.prev?.sets?.length && e.prev.sets.every((q) => !+q.w)));
// what the next set of an exercise will be: what you set, else what you did on the set before, else Atlas's target
function setPlan(e, j) {
  const s = e.sets[j] || {}, before = e.sets.slice(0, j).filter((q) => q.done).pop();
  const ghost = s.ghost ? s.ghost.split("×") : [];
  const w = s.w !== "" && s.w != null ? +s.w : before ? +before.w : e.target != null ? e.target : ghost[0] && ghost[0] !== "BW" ? +ghost[0] : bwLift(e) ? 0 : ""; // bodyweight logs as BW, no "pick a weight" first
  const hi = L.topRep(e.reps), pred = w !== "" ? L.predictReps(e, w, j, get().active?.date) : null;
  const r = s.r !== "" && s.r != null ? +s.r : pred != null ? (hi ? Math.min(hi, pred) : pred) : ghost[1] ? +ghost[1] : hi || "";
  return { w, r, pred };
}
// Atlas's own cues for today's lifts, written on your PC each morning (topic "lift": { "<exercise name>": "<cue>" })
function liftCue(e) {
  const n = atlasNote("lift"); if (!n) return "";
  try { const m = JSON.parse(n.body); return m[e.name] || m[e.id] || ""; } catch { return ""; }
}
VIEWS.workout = () => {
  const a = get().active, f = focusIndex(a), group = focusGroup(a, f), done = setsDone(a), all = setsAll(a);
  let x = `<div class="wbar"><button class="orb" data-act="w-quit" aria-label="Discard workout">${I.x}</button><button class="grow wttl" data-act="w-plan" aria-label="${esc(a.title)}, ${done} of ${all} sets. Show the whole workout"><span class="ttl">${esc(a.title)}</span><span class="clock"><span class="num" id="clock">${mmss((Date.now() - a.startedAt) / 1000)}</span><span id="pace">${paceHTML(a, done, all)}</span></span></button><button class="btn ghost wfin" data-act="w-finish">Finish</button>
    <span class="wsegs" aria-hidden="true">${a.ex.map((e, i) => { const d = e.sets.filter((q) => q.done).length; return `<i class="${group.includes(i) ? "on" : ""}" style="--p:${e.sets.length ? d / e.sets.length : 0}"></i>`; }).join("")}</span></div>`;
  if (f < 0) {
    x += `<section class="allset"><div class="nk">All sets logged</div>${mastHTML("Nice work.")}<p class="meta">${done} sets in ${mmss((Date.now() - a.startedAt) / 1000)}.</p></section>`;
  } else {
    // the day's notes (restart ramp, deload, sore legs) fold into one line until the first set; tap for the full text
    if (a.notes.length && done === 0) x += `<button class="wnote ${a.notes[0].tone || ""}" data-act="w-notes"><span class="dot" aria-hidden="true"></span><span class="grow">${esc(a.notes[0].t)}${a.notes.length > 1 ? `<span class="fog">, and ${a.notes.length - 1} more</span>` : ""}</span><span class="chev">${I.chev}</span></button>`;
    x += group.map((i) => exHTML(a.ex[i], i)).join("");
    // what comes after this one, as a single quiet line; the full list is one tap away
    const next = a.ex.map((e, i) => ({ e, i })).filter(({ e, i }) => !group.includes(i) && !e.sets.every((q) => q.done));
    if (next.length) x += `<button class="wnext" data-act="w-plan"><span class="fog">Next</span><span class="grow">${esc(next[0].e.name)}${next.length > 1 ? `<span class="fog">, then ${next.length - 1} more</span>` : ""}</span><span class="chev">${I.chev}</span></button>`;
  }
  x += `<div class="dkspace"></div>`;
  return x;
};
// the whole workout in a sheet: what's left, then what's done. Tap any lift to jump to it.
function workoutSheet() {
  const a = get().active, f = focusIndex(a), group = focusGroup(a, f);
  const all = a.ex.map((e, i) => ({ e, i })), left = all.filter(({ e }) => !e.sets.every((q) => q.done)), fin = all.filter(({ e }) => e.sets.every((q) => q.done));
  const rowL = ({ e, i }) => `<button class="r" data-act="w-jump" data-i="${i}"><span class="grow"><span class="t">${esc(e.name)}${group.includes(i) ? ` <span class="nowtag">Now</span>` : ""}</span><br><span class="s">${e.sets.length}×${repsTxt(e)}${e.target ? `, ${e.target} lb` : ""}${e.sets.some((q) => q.done) ? `, ${e.sets.filter((q) => q.done).length} done` : ""}</span></span><span class="chev">${I.chev}</span></button>`;
  const rowD = ({ e, i }) => { const best = e.sets.filter((q) => q.w > 0).sort((p, q) => L.e1rm(+q.w, +q.r) - L.e1rm(+p.w, +p.r))[0]; return `<button class="r" data-act="w-jump" data-i="${i}"><span class="okdot">${I.check}</span><span class="grow"><span class="t">${esc(e.name)}</span><br><span class="s">${e.sets.length} sets${best ? `, best ${best.w}×${best.r}` : ""}${e.sets.some((q) => q.pr) ? ", new best" : ""}</span></span><span class="chev">${I.chev}</span></button>`; };
  sheet(`<h2 style="font-size:28px;margin-bottom:4px">${esc(a.title)}</h2><p class="fog sm" style="margin-bottom:6px">${setsDone(a)} of ${setsAll(a)} sets done</p>
    ${left.length ? `<div class="sec">Up next</div><div class="list upnext">${left.map(rowL).join("")}</div>` : ""}
    ${fin.length ? `<div class="sec">Done</div><div class="list donelist">${fin.map(rowD).join("")}</div>` : ""}
    ${a.skipped?.length ? `<div class="sec">Skipped</div><div class="list">${a.skipped.map(({ e }, k) => `<button class="r" data-act="w-unskip" data-k="${k}"><span class="grow"><span class="t">${esc(e.name)}</span><br><span class="s">Tap to bring it back</span></span><span class="chev">${I.chev}</span></button>`).join("")}</div>` : ""}
    <div class="stack"><button class="btn ghost block" data-act="close">Close</button></div>`);
}
function notesSheet() {
  const a = get().active;
  sheet(`<h2 style="font-size:28px;margin-bottom:8px">Today's adjustments</h2><div class="list wnotes">${a.notes.map(noteHTML).join("")}</div><div class="stack"><button class="btn ghost block" data-act="close">Close</button></div>`);
}
// Atlas's why for this lift, plus the full last-time numbers and what Rep predicts: the reading you do between sets, not during one
function whySheet(i) {
  const a = get().active, e = a.ex[i], cur = e.sets.findIndex((q) => !q.done), sp = cur >= 0 ? setPlan(e, cur) : { w: e.target || "", r: "" };
  const cue = liftCue(e), why = leadSplit((e.why || "").replace(/^Atlas:\s*/, "").trim())[0], tip = cue && cue !== why ? cue : "";
  const ps = e.prev?.sets || [];
  sheet(`<div class="nk">${esc(e.name)}</div><h2 style="font-size:28px;margin:2px 0 12px">Why this weight</h2>
    ${why || tip || e.note ? `<p class="cue big">${BAR}<span>${esc([why, tip].filter(Boolean).join(" ") || e.note)}</span></p>` : ""}
    <dl class="meaning">
      <div><dt>Today</dt><dd>${sp.w ? `${sp.w} lb for ${repsTxt(e)} reps` : `${repsTxt(e)} reps`}${e.rir ? `, ${esc(String(e.rir).replace(/(\d)-(\d)/g, "$1–$2"))} reps in reserve` : ""}${e.rest ? `, rest ${mmss(e.rest)}` : ""}.</dd></div>
      ${ps.length ? `<div><dt>${esc(whenLabel(e.prev.date))}</dt><dd class="plate">${factsLast(ps)}</dd></div>` : ""}
      ${sp.pred != null && sp.w ? `<div><dt>Prediction</dt><dd>${predLine(e, sp.w, sp.pred)}</dd></div>` : ""}
    </dl>
    <div class="stack"><button class="btn ghost block" data-act="close">Close</button></div>`);
}
const EFF = [["easy", "Easy"], ["solid", "Solid"], ["hard", "Hard"], ["max", "All-out"]];
function exHTML(e, i) {
  const a = get().active, cur = e.sets.findIndex((q) => !q.done), sp = cur >= 0 ? setPlan(e, cur) : { w: e.target || "", r: "" };
  const tw = +sp.w || 0, simple = e.log === false;
  const pm = e.bar && tw ? B.plateMath(tw) : null;
  const wu = e.bar && tw && !e.sets.some((q) => q.done) ? B.warmups(tw) : [], wd = (a.wu || {})[i] || [];
  const ssTop = e.ss && a.ex[i + 1], ssBot = a.ex[i - 1]?.ss;
  // the number you tap: weight and reps for the set you're on
  const nums = simple ? `<div class="goal"><span class="gr plate">${e.sets.length}<small>×</small>${repsTxt(e)}</span></div>`
    : `<div class="goal ${String(tw).length + String(sp.r).length > 5 ? "long" : ""}" role="group" aria-label="Set ${cur + 1}"><button class="gw plate" data-act="dial" data-i="${i}" data-j="${cur}" data-f="w" aria-label="${tw ? `Weight ${tw} lb` : bwLift(e) ? "Bodyweight" : "Weight not set"}, change">${tw ? `<span class="v">${tw}</span><small>lb</small>` : bwLift(e) ? `<span class="v">BW</span>` : `<span class="v ph">?</span><small>lb</small>`}</button><span class="gx" aria-hidden="true">×</span><button class="gr plate" data-act="dial" data-i="${i}" data-j="${cur}" data-f="r" aria-label="${sp.r} reps, change"><span class="v">${sp.r || "?"}</span></button>
</div><div class="gm">${gmLine(e)}</div>`;
  const tokens = e.sets.map((s, j) => {
    const st = s.done ? "done" : j === cur ? "cur" : "";
    const lab = s.done ? (simple ? I.check : `${s.w ? `${s.w}<small>×</small>` : ""}${s.r}`) : simple ? j + 1 : `${j + 1}`;
    return `<button class="tok plate ${st} ${s.pr ? "pr" : ""} ${s.rpe ? `e-${s.rpe}` : ""}" data-act="set-tap" data-i="${i}" data-j="${j}" style="--k:${j}" aria-label="Set ${j + 1}${s.done ? `, ${s.w} by ${s.r}, done` : ""}">${s.pr ? `<em>PR</em>` : ""}${lab}</button>`;
  }).join("");
  return `<section class="ex now ${ssTop ? "ss-top" : ""} ${ssBot ? "ss-bot" : ""}" id="ex${i}">
    ${ssTop || ssBot ? `<span class="sstag">Superset, alternate sets</span>` : ""}
    <div class="exhead"><h3 class="exname"><button data-act="ex-info" data-v="${esc(e.id)}">${esc(e.name)}</button></h3><button class="more" data-act="ex-more" data-i="${i}" aria-label="More for ${esc(e.name)}"><svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></button></div>
    ${nums}
    <div class="toks" role="group" aria-label="Sets">${tokens}</div>
    ${pm ? `<button class="loadrow" data-act="plates" data-v="${tw}" aria-label="Plates for ${tw} lb">${plateGlyphs(pm.side)}<span class="grow">${pm.side.length ? "each side" : ""}${pm.exact ? "" : `<br><span class="warnline">Closest you can load is ${pm.lower} lb</span>`}</span><span class="chev">${I.chev}</span></button>` : ""}
    ${factsHTML(e, i)}
    ${wu.length ? `<div class="warm"><span class="wl">Warm up</span><div class="wchips">${wu.map((w, k) => `<button class="wchip ${wd[k] ? "on" : ""}" data-act="wu" data-i="${i}" data-k="${k}" aria-pressed="${!!wd[k]}"><b class="plate">${w.w}</b><span>×${w.r}</span></button>`).join("")}</div></div>` : ""}</section>`;
}
// When you last did it, in words: "Monday" this week, "Last week, Thu", or a date further back.
function whenLabel(d) {
  if (!d) return "Last time";
  const today = get().active?.date || iso(), wk = (x) => iso(mondayOf(parse(x)));
  if (wk(d) === wk(today)) return fmt(d, { weekday: "long" });
  const prevMon = new Date(mondayOf(parse(today))); prevMon.setDate(prevMon.getDate() - 7);
  if (wk(d) === iso(prevMon)) return `Last week, ${fmt(d, { weekday: "short" })}`;
  return fmt(d, { month: "short", day: "numeric" });
}
// One quiet line: what you did last time. Tap it for Atlas's why, the prediction and the full numbers.
const factsLast = (ps) => !ps.length ? "" : ps.every((q) => +q.w === +ps[0].w) ? `${ps[0].w || "BW"}<small>×</small>${ps.map((q) => q.r).join(", ")}` : ps.map((q) => `${q.w || "BW"}×${q.r}`).join(", ");
function factsHTML(e, i) {
  const ps = e.prev?.sets || [], lastV = factsLast(ps);
  if (!lastV) return "";
  return `<button class="lastln" data-act="ex-why" data-i="${i}" aria-label="${esc(whenLabel(e.prev.date))}: ${esc(ps.map((q) => `${q.w || "BW"} by ${q.r}`).join(", "))}. Why this weight">
    <span class="lk">${esc(whenLabel(e.prev.date))}</span><b class="plate">${lastV}</b><span class="chev">${I.chev}</span></button>`;
}
// Under the big numbers: the rep range, what Rep predicts you'll get (only when it says something the range doesn't), and the rest.
function gmLine(e) {
  return `${repsTxt(e)} reps${e.rest ? `, rest ${mmss(e.rest)}` : ""}`;
}
// "Predicted 9 reps at 135 today": from your recent bests on this lift, adjusted for this morning's readiness
function predLine(e, w, pred) {
  const st = L.strengthToday(get().active?.date || iso()), lo = L.lowRep(e.reps), hi = L.topRep(e.reps);
  const tail = pred > hi + 1 ? " That's past the range, so this weight should go up soon." : lo && pred < lo ? " That's under the range, so it's fine to go lighter." : "";
  return `Predicted <b>${pred} reps</b> at ${w}${st ? ` with recovery at ${st.score}` : ""}.${tail}`;
}
// ── THE DOCK ─────────────────────────────────────────
// One panel by your thumb holds everything you touch: Atlas's line, how the set felt, and one big button that is
// "Log set" while you lift and the rest timer while you rest. Atlas only ever speaks here, so nothing pops up over
// anything. It's built once and updated in place, so every change can move instead of blinking.
// Atlas is the loaded bar: it bends with how hard the set was, and springs back.
const BAR = `<svg class="atbar" viewBox="0 0 56 34" aria-hidden="true"><path d="M3 17 Q28 17 53 17"/><g><rect x="8" y="3" width="4" height="28" rx="1.5"/><rect x="44" y="3" width="4" height="28" rx="1.5"/></g><rect x="14" y="7" width="4" height="20" rx="1.5"/><rect x="38" y="7" width="4" height="20" rx="1.5"/></svg>`;
const logDock = document.createElement("div"); logDock.id = "logdock";
logDock.innerHTML = `<i class="dk-bg" aria-hidden="true"></i>
  <div class="dk-say"><button class="dk-line" data-act="dock-why">${BAR}<span class="dk-txt" role="status"></span></button><button class="dk-use" data-act="rest-use" hidden></button></div>
  <div class="reff" role="group" aria-label="How did that set feel" hidden>${[["easy", "Easy"], ["solid", "Solid"], ["hard", "Hard"], ["max", "All-out"]].map(([k, l]) => `<button data-act="rest-eff" data-v="${k}" aria-pressed="false">${l}</button>`).join("")}</div>
  <div class="dk-act"><button class="btn chalk logbtn" data-act="log-next"></button>
    <div class="dk-rest"><button data-act="rest-adj" data-v="-15" aria-label="15 seconds less">−15</button><button class="dk-time" data-act="rest-skip" aria-label="Skip the rest"><i aria-hidden="true"></i><b class="plate">0:00</b><span>Skip</span></button><button data-act="rest-adj" data-v="15" aria-label="15 seconds more">+15</button></div></div>`;
document.body.append(logDock);
const dk = { bg: $(".dk-bg", logDock), say: $(".dk-say", logDock), txt: $(".dk-txt", logDock), use: $(".dk-use", logDock), eff: $(".reff", logDock), log: $(".logbtn", logDock), rest: $(".dk-rest", logDock), time: $(".dk-time b", logDock), fill: $(".dk-time i", logDock), path: $(".atbar path", logDock), mode: "", lock: 0 };
// a small spring, only running while the bar is actually moving
const bar = { x: 0, v: 0, to: 0, raf: 0 };
function bend(to, kick = 0) {
  bar.to = to; bar.v += kick;
  const draw = () => dk.path.setAttribute("d", `M3 17 Q28 ${(17 + bar.x * 2).toFixed(2)} 53 17`);
  if (calm()) { bar.x = to; bar.v = 0; return draw(); }
  if (bar.raf) return;
  let last = performance.now(), acc = 0;
  const step = (t) => {
    acc = Math.min(64, acc + t - last); last = t;
    for (; acc >= 8; acc -= 8) { bar.v += (bar.to - bar.x) * 0.03; bar.v *= 0.9; bar.x += bar.v; } // fixed 8 ms steps: same feel at 60 and 120 Hz
    const still = Math.abs(bar.v) < 0.01 && Math.abs(bar.to - bar.x) < 0.03; if (still) { bar.x = bar.to; bar.v = 0; }
    draw(); bar.raf = still ? 0 : requestAnimationFrame(step);
  };
  bar.raf = requestAnimationFrame(step);
}
const BEND = { easy: 0, solid: 4, hard: 8, max: 12 };
// the set you can rate: the one you just logged. Kept by reference, so skipping or swapping a lift can't point it at another one.
let ask = null, aside = null, asideT;
// a short note from something you just did (swapped, added a set): Atlas says it, then goes back to his line
function dockSay(t) { aside = t; clearTimeout(asideT); asideT = setTimeout(() => { aside = null; updDock(); }, 2400); updDock(); }
const exDone = (e) => e.sets.every((q) => q.done);
function dockMode(a) {
  const over = a.ex.every(exDone);
  if (ask && !(a.ex.includes(ask.e) && ask.e.sets.includes(ask.s) && ask.s.done)) ask = null;
  // everything logged (or the app was reopened there): the last set you did is the one to rate
  if (over && !ask) { const all = a.ex.flatMap((e) => e.sets.map((s) => ({ e, s }))).sort((p, q) => (q.s.at || 0) - (p.s.at || 0)); ask = all[0] || null; }
  return over ? "last" : rest.on && rest.kind === "Rest" && !rest.fired ? "rest" : "lift";
}
const DONE_NOTE = { easy: "Noted. You had more in the tank.", solid: "Noted. Right where it should be.", hard: "Noted. Good one to finish on.", max: "Noted. That was everything you had." };
function dockLine(a, mode, n) {
  const rated = ask?.s.rpe, can = ask && ask.e.log !== false;
  if (mode === "last") return { t: !can ? "That's everything. Finish when you're ready." : rated ? DONE_NOTE[rated] : `${ask.pr ? `New best: ${ask.s.w} × ${ask.s.r}. ` : ""}That's the last one. How did it feel?`, gold: ask?.pr && !rated };
  if (mode === "rest" && ask) {
    const fin = exDone(ask.e);
    if (can && !rated) return { t: ask.pr ? `New best: ${ask.s.w} × ${ask.s.r}. How did it feel?` : fin ? `${ask.e.name} done. How did that set feel?` : `${ask.d || "Logged"}. How did it feel?`, gold: ask.pr };
    const r = restNote(ask.e, ask.s); return rated && fin ? { ...r, t: `Noted. ${r.t}` } : r;
  }
  if (!n) return { t: "" };
  if (ask?.hop) return { t: `${rated ? "Noted. " : ""}Now ${n.e.name}.${can && !rated ? " How did that set feel?" : ""}` };
  const before = n.e.sets.slice(0, n.j).filter((q) => q.done).pop();
  if (before) return +n.w !== +before.w && n.w ? { t: `${n.w} lb now. Aim for ${n.r} clean reps.` } : restNote(n.e, before);
  const cue = liftCue(n.e) || (n.e.why || "").replace(/^Atlas:\s*/, "").trim() || n.e.note;
  return { t: cue ? leadSplit(cue)[0] : n.e.log === false ? "Take your time with these." : n.w === "" ? "First time on this one. Pick a weight you could do 2 more reps with." : `Aim for ${n.r} clean reps.` };
}
// Change the dock, then play the difference: the panel grows or shrinks from where it was, Atlas's line rides along,
// and the rating row fades in. Starting from what's on screen means a quick second tap never makes it jump.
function morph(fn) {
  const shown = logDock.classList.contains("on"), h0 = shown ? dk.bg.getBoundingClientRect().height : 0, y0 = shown ? dk.say.getBoundingClientRect().top : 0, had = !dk.eff.hidden;
  [dk.bg, dk.say].forEach((el) => el.getAnimations().forEach((x) => x.cancel()));
  fn();
  if (!shown || calm()) return;
  const o = { duration: 320, easing: "cubic-bezier(.2, .8, .2, 1)" }, h1 = logDock.offsetHeight, y1 = dk.say.getBoundingClientRect().top;
  if (Math.abs(h1 - h0) > 1) dk.bg.animate([{ height: `${h0}px` }, { height: `${h1}px` }], o);
  if (Math.abs(y1 - y0) > 1) dk.say.animate([{ transform: `translateY(${y0 - y1}px)` }, { transform: "none" }], o);
  if (!had && !dk.eff.hidden) [...dk.eff.children].forEach((b, k) => b.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { ...o, duration: 260, delay: 60 + k * 25, fill: "backwards" }));
}
function nextSet() {
  const a = get().active; if (!a || view !== "workout") return null;
  const g = focusGroup(a, focusIndex(a)).filter((k) => !exDone(a.ex[k])); if (!g.length) return null; // only lifts with sets left, so an uneven superset can't get stuck
  // in a superset, whichever exercise is behind goes next
  const i = g.reduce((b, k) => (a.ex[k].sets.filter((q) => q.done).length < a.ex[b].sets.filter((q) => q.done).length ? k : b), g[0]);
  const e = a.ex[i], j = e.sets.findIndex((q) => !q.done); if (j < 0) return null;
  return { i, j, e, ...setPlan(e, j) };
}
function updDock() {
  const a = get().active;
  if (!a || view !== "workout") return logDock.classList.remove("on");
  const mode = dockMode(a), n = nextSet(), said = dockLine(a, mode, n), line = aside ? { t: aside } : said;
  const eff = !!ask && ask.e.log !== false && (mode !== "lift" || !!ask.hop), next = n?.e.sets[n.j];
  const use = !aside && said.w && next && +(next.w || n.w) !== +said.w ? said.w : null;
  morph(() => {
    logDock.classList.add("on");
    const t = String(line.t).replace(/(\d) (lb|reps?|×)/g, "$1\u00a0$2").replace(/× (\d)/g, "×\u00a0$1");
    if (dk.txt.textContent !== t) { dk.txt.textContent = t; if (!calm()) dk.txt.animate([{ opacity: 0, transform: "translateY(5px)" }, { opacity: 1, transform: "none" }], { duration: 240, easing: "cubic-bezier(.2, .8, .2, 1)" }); }
    dk.say.classList.toggle("gold", !!line.gold);
    dk.use.hidden = !use; if (use) { dk.use.textContent = `Use ${use}`; dk.use.dataset.v = use; }
    dk.eff.hidden = !eff;
    dk.eff.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", ask?.s.rpe === b.dataset.v));
    const resting = mode === "rest";
    logDock.classList.toggle("resting", resting); dk.log.inert = resting; dk.rest.inert = !resting;
    if (!resting) {
      const last = mode === "last", quiet = last && eff && !ask.s.rpe, lg = n && n.e.log !== false, needW = lg && n.w === "", needR = lg && !needW && !(+n.r > 0);
      dk.log.dataset.act = last ? "w-finish" : "log-next"; dk.log.classList.toggle("quiet", quiet); dk.log.classList.toggle("mid", last);
      dk.log.innerHTML = last ? `<span class="lk">${quiet ? "Finish without rating" : "Finish workout"}</span>`
        : needW ? `<span class="lk">Set ${n.j + 1}: pick a weight</span><span class="lv plate"><small>lb</small></span>`
        : needR ? `<span class="lk">Set ${n.j + 1}: pick reps</span><span class="lv plate">${n.w || "BW"}<small> × </small>?</span>`
        : `<span class="lk">Log set ${n.j + 1}</span><span class="lv plate">${lg ? `${n.w || "BW"}<small> × </small>${n.r}` : repsTxt(n.e)}</span>`;
    }
    // the button just became something else under your thumb: ignore a double tap
    if (mode !== dk.mode) { if (dk.mode) dk.lock = performance.now() + 450; dk.mode = mode; }
  });
  bend(mode === "lift" && !ask?.hop ? 0 : ask ? BEND[ask.s.rpe] ?? 5 : 0);
}
logDock.addEventListener("click", (ev) => { if (ev.target.closest(".dk-act") && performance.now() < dk.lock) { ev.stopPropagation(); ev.preventDefault(); } }, true);
function logNext() {
  const n = nextSet(); if (!n) return;
  if (n.e.log !== false && n.w === "") return dialSheet(n.i, n.j, "w");
  // no reps yet (a new lift, or nothing to predict from): ask, rather than log the set as 0 reps
  if (n.e.log !== false && !(+n.r > 0)) return dialSheet(n.i, n.j, "r");
  logSet(n.i, n.j);
}
// Pace: are you moving at the speed the plan assumes? Measured from your first logged set (warm-ups don't count),
// each set is expected to take about 40 s of work plus that exercise's rest. Within 90 s either way is "on pace".
const SET_WORK = 40;
function pace(a) {
  const done = a.ex.flatMap((e) => e.sets.filter((s) => s.done && s.at).map((s) => ({ at: s.at, rest: e.rest || 60 }))).sort((x, y) => x.at - y.at);
  const left = a.ex.reduce((t, e) => t + e.sets.filter((s) => !s.done).length * (SET_WORK + (e.rest || 60)), 0);
  if (done.length < 2) return { diff: null, left };
  const actual = (done[done.length - 1].at - done[0].at) / 1000;
  const expected = done.slice(0, -1).reduce((t, d) => t + d.rest + SET_WORK, 0);
  return { diff: actual - expected, left };
}
function paceHTML(a, done, all) {
  const p = pace(a), mins = (s) => Math.max(1, Math.round(Math.abs(s) / 60));
  if (p.diff == null) return "";
  if (Math.abs(p.diff) < 90) return `<span class="pace on">On pace</span>`;
  return p.diff > 0 ? `<span class="pace behind">${mins(p.diff)} min behind</span>` : `<span class="pace ahead">${mins(p.diff)} min ahead</span>`;
}
let clockT;
after.workout = () => { updDock(); clearInterval(clockT); clockT = setInterval(() => { const c = $("#clock"), a = get().active; if (!c || !a) return clearInterval(clockT); c.textContent = mmss((Date.now() - a.startedAt) / 1000); }, 1000); };
// how this set compares with the same set last time, in a few words
function setDelta(e, j, s) {
  const p = e.prev?.sets?.[j] || e.prev?.sets?.at(-1); if (!p || e.log === false) return "";
  const dw = (+s.w || 0) - (+p.w || 0), dr = (+s.r || 0) - (+p.r || 0);
  if (dw > 0) return `+${dw} lb on last time`;
  if (dw < 0) return dr > 0 ? `${dr} more rep${dr > 1 ? "s" : ""} at ${-dw} lb lighter` : `${-dw} lb lighter than last time`;
  if (dr > 0) return `${dr} more rep${dr > 1 ? "s" : ""} than last time`;
  if (dr < 0) return `${-dr} rep${dr < -1 ? "s" : ""} short of last time`;
  return "Matched last time";
}
// Atlas's note for the next set, given the one you just did and how it felt. w = a weight he'd suggest instead.
function restNote(e, s) {
  const a = get().active, i = a.ex.indexOf(e), nx = e.sets.findIndex((q) => !q.done);
  if (nx < 0) { const n2 = a.ex.slice(i + 1).concat(a.ex.slice(0, i)).find((x) => !exDone(x)); return { t: n2 ? `Next up is ${n2.name}${n2.target ? ` at ${n2.target} lb` : ""}.` : "That's the last set. Finish when you're ready." }; }
  if (e.log === false) return { t: `${nx + 1 === e.sets.length ? "Last set" : `Set ${nx + 1}`} next.` };
  const lo = L.lowRep(e.reps), hi = L.topRep(e.reps), w = +s.w || 0, r = +s.r || 0, up = w ? L.stepW(e, w, 1) : 0, down = w ? L.stepW(e, w, -1) : 0;
  if (s.rpe === "max" || (lo && r < lo)) return down < w ? { t: `${r < lo ? `Under ${lo} reps` : "That was all-out"}. Drop to ${down} lb so the reps stay clean.`, w: down } : { t: `${r < lo ? `Under ${lo} reps` : "That was all-out"}. Take the full rest, then go for clean reps.` };
  if (hi && r >= hi && s.rpe === "easy" && up !== w) return { t: `Top of the range and it felt easy. Try ${up} lb for the next set.`, w: up };
  if (hi && r > hi + 1 && up !== w) return { t: `${r} reps is past the range. ${up} lb next set will keep you in it.`, w: up };
  if (s.rpe === "hard") return { t: `Hard is right where you want it. Same ${w ? `${w} lb` : "again"}, aim for ${Math.max(lo || 1, r - 1)} or more.` };
  const pr = w ? L.predictReps(e, w, nx, a.date) : null;
  // 0 means the weight is past today's estimate: say that instead of "× 0 predicted"
  if (pr === 0 && down !== w) return { t: `${w} lb is above today's estimate. Try ${down} lb if the reps stall.`, w: down };
  const nxR = pr ? Math.min(pr, hi || pr) : r;
  return { t: `Same ${w ? `${w} lb` : "again"}. ${pr ? `I'd expect ${nxR} rep${nxR === 1 ? "" : "s"}${pr < r ? " as you tire" : ""}.` : hi && r >= hi ? "Hit the top again and the weight goes up next time." : `Aim for ${nxR}.`}` };
}
function logSet(i, j) {
  const a = get().active, e = a.ex[i], s = e.sets[j]; if (!s || s.done) return;
  if (e.log !== false) { const sp = setPlan(e, j); s.w = sp.w === "" ? 0 : sp.w; s.r = sp.r === "" ? 0 : sp.r; }
  s.done = true; s.at = Date.now();
  // keep the raw prediction for this set so Rep can learn how far off it runs on this lift
  if (e.log !== false && s.w > 0) { const p0 = L.predictReps(e, s.w, j, a.date, true); if (p0 != null) s.pred = p0; }
  // carry the weight forward to the next sets you haven't touched
  if (e.log !== false) e.sets.slice(j + 1).forEach((q) => { if (!q.done && (q.w === "" || q.w == null)) q.w = s.w; });
  let pr = false;
  if (e.log !== false && s.w > 0 && s.r > 0) {
    const prior = L.exerciseHistory(e.id).filter((h) => h.date < a.date).map((h) => h.e1rm);
    const sessionBest = Math.max(0, ...e.sets.filter((q, k) => q.done && k !== j && q.w > 0).map((q) => L.e1rm(+q.w, +q.r)));
    const me = L.e1rm(+s.w, +s.r);
    if (prior.length && me > Math.max(...prior) + 0.5 && me > sessionBest) { s.pr = pr = true; }
  }
  save(); haptic();
  a.justDone = `${i}:${j}`;
  const all = e.sets.every((q) => q.done), partner = e.ss ? a.ex[i + 1] : null;
  const d = setDelta(e, j, s);
  const hop = !!(partner && partner.sets[j] && !partner.sets[j].done);
  ask = { e, s, d, pr, hop }; aside = null;
  if (pr) sound("pr");
  bend(BEND.solid, pr ? -2.6 : 1.4);
  if (hop || a.ex.every(exDone)) stopRest();
  else if (a.ex[i - 1]?.ss && !all) startRest(e.rest || 90, `Next round: ${a.ex[i - 1].name}`);
  else if (e.rest) startRest(e.rest, all ? `Next: ${a.ex.slice(i + 1).concat(a.ex).find((x) => !exDone(x))?.name}` : `${j + 2 === e.sets.length ? "Last set" : `Set ${j + 2}`} next`);
  else stopRest();
  wRender();
  if (pr) { const c = $(`#ex${i}`); c?.classList.add("sheen"); }
  // finished this exercise: fold it away and bring the next one up
  if (all && !partner) setTimeout(() => { if (view !== "workout") return; $(`#ex${i}`)?.classList.add("leaving"); setTimeout(() => { a.focus = null; save(); wRender(true); scrollTo({ top: 0, behavior: calm() ? "auto" : "smooth" }); }, calm() ? 0 : 180); }, 550);
}
function unlogSet(i, j) { const s = get().active.ex[i].sets[j]; s.done = false; s.pr = false; delete s.rpe; ask = null; save(); stopRest(); wRender(); }
// re-draw the workout in place (no page entrance), then let the set you just logged pop
function wRender(fresh = false) {
  keepScroll(render);
  const a = get().active; if (!a) return;
  if (fresh) app.querySelector(".ex.now")?.classList.add("arrive");
  if (a.justDone) { const [i, j] = a.justDone.split(":"); app.querySelector(`.tok[data-i="${i}"][data-j="${j}"]`)?.classList.add("pop"); a.justDone = null; }
}
// tap a number to change it: big number, − and + that step through weights you can load, and a few one-tap picks
let dial = null;
function dialSheet(i, j, f) {
  const e = get().active.ex[i], sp = setPlan(e, j), s = e.sets[j];
  dial = { i, j, f, v: f === "w" ? (s.done ? +s.w : +sp.w || e.target || (e.bar ? get().settings.bar : 0)) : (s.done ? +s.r : +sp.r || L.topRep(e.reps) || 8) };
  sheet(`<div id="dialBody">${dialHTML()}</div>`);
}
function dialHTML() {
  const { i, j, f, v } = dial, e = get().active.ex[i], s = e.sets[j];
  let picks = [];
  if (f === "w") { const lastTop = e.prev ? Math.max(...e.prev.sets.map((q) => +q.w || 0)) : null; picks = [[e.target, "Today"], [lastTop, "Last time"], [e.target ? L.stepW(e, e.target, -1) : null, "Lighter"], [e.target ? L.stepW(e, e.target, 1) : null, "Heavier"]]; }
  else { const lo = L.lowRep(e.reps), hi = L.topRep(e.reps); for (let r = lo; r <= hi && picks.length < 6; r++) if (r > 0) picks.push([r, ""]); }
  picks = picks.filter(([p], k, arr) => p != null && p !== "" && arr.findIndex(([q]) => q === p) === k);
  const pm = f === "w" && e.bar && v ? B.plateMath(v) : null;
  // on a bodyweight lift, 0 reads BW; + adds weight (a belt or a vest), − back to 0 is bodyweight again
  const bw = f === "w" && !v && bwLift(e), wl = (p) => (!+p && bwLift(e) ? "BW" : p);
  return `<div class="nk" style="text-align:center">${esc(e.name)}, set ${j + 1}${s.done ? ", logged" : ""}</div>
    <div class="stepper big"><button data-act="dial-adj" data-v="-1" aria-label="${f === "w" ? "Lighter" : "One less rep"}">−</button><span class="dialv plate">${bw ? "BW" : `${v}<small>${f === "w" ? "lb" : "reps"}</small>`}</span><button data-act="dial-adj" data-v="1" aria-label="${f === "w" ? "Heavier" : "One more rep"}">+</button></div>
    ${pm ? `<div class="dialplates">${plateGlyphs(pm.side)}<span class="fog sm">${pm.side.length ? "each side" : ""}</span></div>` : ""}
    ${picks.length ? `<div class="chips dialpicks">${picks.map(([p, l]) => `<button class="chip" data-act="dial-set" data-v="${p}" aria-pressed="${p === v}">${l ? `<span class="fog">${l}</span> ` : ""}<b class="plate">${f === "w" ? wl(p) : p}</b></button>`).join("")}</div>` : ""}
    <div class="stack"><button class="btn chalk block" data-act="dial-ok">Use ${bw ? "bodyweight" : `${v} ${f === "w" ? "lb" : "reps"}`}${f === "w" && !s.done && e.sets.length > j + 1 ? (j === 0 ? " for every set" : " from here on") : ""}</button><button class="btn ghost block" data-act="close">Cancel</button></div>`;
}
function dialAdj(dir) {
  const e = get().active.ex[dial.i];
  dial.v = dial.f === "w" ? L.stepW(e, dial.v, dir) : Math.max(0, Math.min(50, dial.v + dir));
  reSheet("#dialBody", dialHTML());
}
function dialOk() {
  const { i, j, f, v } = dial, e = get().active.ex[i], s = e.sets[j];
  if (f === "w") { s.w = v; if (!s.done) e.sets.slice(j + 1).forEach((q) => { if (!q.done) q.w = v; }); }
  else s.r = v;
  if (s.done && e.log !== false) { s.pr = false; }
  save(); closeSheet(); wRender(); haptic();
}
// tap a set token: the next one logs from the button, a logged one opens to edit, undo or delete
function setSheet(i, j) {
  const e = get().active.ex[i], s = e.sets[j];
  if (!s.done) {
    get().active.focus = i;
    return sheet(`<div class="nk">${esc(e.name)}</div><h2 style="font-size:28px;margin:2px 0 6px">Set ${j + 1}</h2><p class="fog sm">Not logged yet. Use the button at the bottom when you've done it.</p>
      <div class="stack">${e.sets.length > 1 ? `<button class="btn block" data-act="set-del" data-i="${i}" data-j="${j}">Remove this set</button>` : ""}<button class="btn ghost block" data-act="close">Close</button></div>`);
  }
  sheet(`<div class="nk">${esc(e.name)}, set ${j + 1}</div>
    ${e.log === false ? `<h2 style="font-size:30px;margin:4px 0 6px">Done</h2>` : `<div class="goal sheetgoal"><button class="gw plate" data-act="dial" data-i="${i}" data-j="${j}" data-f="w"><span class="v">${s.w || "BW"}</span>${s.w ? "<small>lb</small>" : ""}</button><span class="gx">×</span><button class="gr plate" data-act="dial" data-i="${i}" data-j="${j}" data-f="r"><span class="v">${s.r}</span></button></div>
    <p class="fog sm">${esc(setDelta(e, j, s) || "Tap a number to fix it.")}</p>
    <div class="sec" style="margin-top:20px">How did it feel?</div><div class="seg glass pill" role="group">${EFF.map(([k, n]) => `<button data-act="eff" data-i="${i}" data-j="${j}" data-v="${k}" aria-pressed="${s.rpe === k}">${n}</button>`).join("")}</div>`}
    <div class="stack"><button class="btn block" data-act="set-undo" data-i="${i}" data-j="${j}">Mark as not done</button>${e.sets.length > 1 ? `<button class="btn danger block" data-act="set-del" data-i="${i}" data-j="${j}">Delete set</button>` : ""}<button class="btn ghost block" data-act="close">Close</button></div>`);
}
// everything that isn't logging lives here
function exMore(i) {
  const e = get().active.ex[i], tw = e.target || setPlan(e, Math.max(0, e.sets.findIndex((q) => !q.done))).w;
  const row = (act, t, s, extra = "") => `<button class="r" data-act="${act}" data-i="${i}" ${extra}><span class="grow"><span class="t">${t}</span>${s ? `<br><span class="s">${s}</span>` : ""}</span><span class="chev">${I.chev}</span></button>`;
  sheet(`<div class="nk">Exercise ${i + 1}</div><h2 style="font-size:28px;margin:2px 0 14px">${esc(e.name)}</h2><div class="list">
    ${swapOptions(e).length ? row("swap", "Swap exercise", "Same muscles, different movement") : ""}
    ${row("set-add", "Add a set", `${e.sets.length} now`)}
    ${e.sets.length > 1 && !e.sets.at(-1).done ? row("set-pop", "Remove a set", `Leaves ${e.sets.length - 1}`) : ""}
    ${e.bar ? row("plates", "Plate calculator", "", `data-v="${tw || get().settings.bar}"`) : ""}
    ${row("ex-info", "How to do it", "", `data-v="${esc(e.id)}"`)}
    ${get().active.ex.length > 1 ? row("ex-skip", "Skip for today", "Moves on. Bring it back from the title.") : ""}</div>
    <div class="stack"><button class="btn ghost block" data-act="close">Close</button></div>`);
}

let saveT; const saveSoon = () => { clearTimeout(saveT); saveT = setTimeout(save, 300); };

// Swap: the plan's own alternatives first, then library lifts that work the same main muscle, ranked by how much they overlap.
// Each shows what it works and when you last did it, so you can pick one you have numbers for.
function swapOptions(e) {
  const curId = e.id, base = e.orig || e, muscles = (EXERCISES[base.id]?.muscles || base.muscles || e.muscles || []);
  const main = muscles[0], seen = new Set([curId]), out = [];
  const add = (id, name) => { if (!id || seen.has(id)) return; seen.add(id); out.push({ id, name: name || EXERCISES[id]?.name || id }); };
  if (e.orig) add(e.orig.id, e.orig.name);
  for (const x of base.alts || []) add(x.id, x.name);
  const lib = Object.entries(EXERCISES).filter(([id, x]) => !seen.has(id) && main && x.muscles?.[0] === main)
    .map(([id, x]) => [id, x, x.muscles.filter((m) => muscles.includes(m)).length]).sort((p, q) => q[2] - p[2]).slice(0, 6);
  for (const [id, x] of lib) add(id, x.name);
  return out.map((o) => { const lib = EXERCISES[o.id], h = L.exerciseHistory(o.id), last = h[h.length - 1];
    const what = (lib?.muscles || []).slice(0, 2).map((m) => B.MUSCLES[m] || m).join(" and ");
    return { ...o, sub: [what, last ? `last ${fmt(last.date, { month: "short", day: "numeric" })}` : "new to you"].filter(Boolean).join(", ") }; });
}
function swapSheet(i) {
  const e = get().active.ex[i], opts = swapOptions(e);
  sheet(`<h2 style="font-size:26px">Swap ${esc(e.name)}</h2><p class="fog sm" style="margin:6px 0 12px">Same muscles, different movement. Handy if something pinches or the station's busy.</p>
    ${opts.length ? `<div class="list">${opts.map((a) => `<button class="r" data-act="swap-to" data-i="${i}" data-id="${esc(a.id)}" data-name="${esc(a.name)}"><span class="grow"><span class="t">${esc(a.name)}</span><br><span class="s">${esc(a.sub)}</span></span><span class="chev">${I.chev}</span></button>`).join("")}</div>`
      : `<p class="fog">No other exercise in the library works the same muscles yet. You can add one in Settings, Workouts and week.</p>`}
    <div class="stack"><button class="btn ghost block" data-act="close">Keep ${esc(e.name)}</button></div>`);
}
function swapTo(i, id, name) {
  const a = get().active, e = a.ex[i];
  e.orig ||= { id: e.id, name: e.name, alts: e.alts, bar: e.bar, db: e.db, muscles: e.muscles };
  const back = id === e.orig.id;
  const lib = EXERCISES[id];
  e.id = id; e.name = name; e.bar = back ? e.orig.bar : !!lib?.bar; e.db = back ? e.orig.db : !!lib?.db; e.muscles = back ? e.orig.muscles : lib?.muscles || e.muscles;
  e.prev = L.prevSets(id, iso(new Date(parse(a.date) - 864e5)));
  e.target = e.prev ? Math.max(...e.prev.sets.map((s) => s.w)) : null; e.why = "";
  e.sets.forEach((s) => { if (!s.done) { s.w = e.target ?? ""; s.ghost = ""; } });
  save(); closeSheet(); keepScroll(render); toast(`Swapped to ${name}`);
}
// ── PLATES ───────────────────────────────────────────
// Steps only through weights you can actually load with your plates, and draws one side of the bar to scale.
let plateW = 135;
function plateSheet(w) { plateW = B.loadable(Math.max(get().settings.bar, +w || 135)); sheet(`<div id="plateBody">${plateHTML()}</div>`); }
function plateStep(dir) {
  const T = B.loadableTotals(Math.max(700, plateW + 200)); let k = T.findIndex((t) => t >= plateW);
  if (k < 0) k = T.length - 1; if (T[k] !== plateW && dir < 0) k++;
  plateW = T[Math.max(0, Math.min(T.length - 1, k + dir))];
}
const plateList = () => { const { plates, plateCounts = {} } = get().settings; return plates.map((p) => (plateCounts[p] ? `${p}×${plateCounts[p]}` : `${p}`)).join(", "); };
function plateHTML() {
  const m = B.plateMath(plateW), { bar } = get().settings, side = m.exact ? m.side : B.plateMath(m.lower).side, per = (m.exact ? plateW - bar : m.lower - bar) / 2;
  const a = get().active, quick = a ? [...new Set(a.ex.filter((e) => e.bar && e.target).map((e) => e.target))] : [];
  const slabs = side.map((p, k) => `<span class="slab ${plateTone(p)}" style="--k:${k}"><b>${p}</b></span>`).join("");
  const order = side.length ? side.map((p, k) => (k === 0 ? `${p}` : k === side.length - 1 ? `then ${p}` : `${p}`)).join(", ") : "";
  return `<div class="pltop"><div class="nk">Load the bar</div>
    <div class="stepper"><button data-act="pl-adj" data-v="-1" aria-label="Lighter">−</button><span class="pltotal plate">${m.exact ? plateW : m.lower}<small>lb</small></span><button data-act="pl-adj" data-v="1" aria-label="Heavier">+</button></div>
    ${quick.length ? `<div class="plquick">${quick.map((q) => `<button class="chip" data-act="pl-set" data-v="${q}" aria-pressed="${q === plateW}">${q}</button>`).join("")}</div>` : ""}</div>
    <div class="sidebar" aria-hidden="true"><span class="shaft"></span><span class="collar"></span>${slabs}<span class="sleeve"></span></div>
    <div class="plsum">${side.length ? `<p class="plbig"><b class="plate">${per}</b> lb on each side</p><p class="fog">Slide on ${order}. Same on the other side, then the collar.</p>` : `<p class="plbig">Just the bar</p><p class="fog">${bar} lb with no plates.</p>`}</div>
    <p class="xs dim" style="text-align:center;margin-top:14px">${bar} lb bar. Your plates: ${plateList()} lb. Change them in Settings.</p>
    <div class="stack"><button class="btn block" data-act="close">Done</button></div>`;
}
function finishSheet() {
  const a = get().active, over = a.ex.every(exDone);
  if (over && !a.rang) { a.rang = true; sound("finish"); }
  // leaving early from the header: the last set you logged can still be rated here
  const ls = over ? null : a.ex.flatMap((e, i) => e.sets.map((s, j) => ({ e, s, i, j }))).filter((q) => q.s.done && q.e.log !== false).sort((p, q) => (q.s.at || 0) - (p.s.at || 0))[0];
  const done = a.ex.flatMap((e) => e.sets.filter((s) => s.done));
  const vol = done.reduce((t, s) => t + (+s.w || 0) * (+s.r || 0), 0);
  const prs = a.ex.filter((e) => e.sets.some((s) => s.pr)).map((e) => e.name);
  const prev = get().sessions.filter((q) => q.key === a.key && q.kind === "lift" && q.date < a.date).pop();
  const pvol = prev ? prev.ex.flatMap((e) => e.sets.filter((s) => s.done)).reduce((t, s) => t + (+s.w || 0) * (+s.r || 0), 0) : 0;
  const gain = pvol > 0 && vol > pvol ? vol - pvol : 0;
  sheet(`<h2>Nice session.</h2><div class="tiles" style="margin-top:16px"><div class="tile"><div class="v plate" data-count="${done.length}">${done.length}</div><div class="k">sets</div></div><div class="tile"><div class="v plate">${mmss((Date.now() - a.startedAt) / 1000)}</div><div class="k">time</div></div><div class="tile"><div class="v plate"${vol < 1000 ? ` data-count="${vol}"` : ""}>${vol >= 1000 ? (vol / 1000).toFixed(1) + "k" : vol}</div><div class="k">lb moved</div></div></div>
    ${gain ? `<p class="gain"><b class="plate">+${gain} lb</b> more than your last ${esc(a.title)}, ${esc(whenLabel(prev.date).replace(/^Last week/, "last week"))}.</p>` : ""}
    ${streakPeak(a.date)}
    ${prs.length ? `<div style="margin-top:10px">${noteHTML({ tone: "steady", t: `New best${prs.length > 1 ? "s" : ""}`, d: prs.join(", ") })}</div>` : ""}
    ${ls && !ls.s.rpe ? `<div class="sec">How did your last set of ${esc(ls.e.name)} feel?</div><div class="seg glass pill" role="group">${EFF.map(([k, n]) => `<button data-act="eff" data-i="${ls.i}" data-j="${ls.j}" data-v="${k}" aria-pressed="false">${n}</button>`).join("")}</div>` : ""}
    <div class="sec">Notes</div><textarea id="fNotes" rows="3" aria-label="Notes" placeholder="Anything pinch or feel off? Optional"></textarea>
    <div class="stack"><button class="btn chalk block" data-act="w-save" ${done.length ? "" : "disabled"}>Save workout</button><button class="btn ghost block" data-act="close">Keep going</button></div>`);
}
// The end of a workout is what you remember (peak-end). If this session is the one that locks in the week, say so.
function streakPeak(date) {
  if (L.weekCount(date) + 1 !== L.STREAK_NEED) return "";
  const n = L.streak(date) + 1;
  return `<div class="speak"><b class="plate" data-count="${n}">${n}</b><span><b>${n === 1 ? "Streak started" : "Streak extended"}</b><br><span class="fog">${n === 1 ? "This week counts. Two lifts next week makes it two." : `${n} weeks in a row with at least ${L.STREAK_NEED} lifts.`}</span></span></div>`;
}
function saveWorkout() {
  const a = get().active;
  if (!a.rang) sound("finish");
  get().sessions.push({ id: uid(), date: a.date, key: a.key, kind: "lift", title: a.title, full: a.full, soreness: a.soreness, areas: a.areas, startedAt: a.startedAt, endedAt: Date.now(), notes: $("#fNotes")?.value || "",
    ex: a.ex.map((e) => ({ id: e.id, name: e.name, group: e.group, muscles: e.muscles, log: e.log !== false, reps: e.reps, sets: e.sets.map((s) => ({ w: +s.w || 0, r: +s.r || 0, done: !!s.done, ...(s.rpe ? { rpe: s.rpe } : {}), ...(s.pred != null ? { pred: s.pred } : {}), ...(s.at ? { at: s.at } : {}) })) })) });
  get().active = null; ask = null; save(); stopRest(); closeSheet(); haptic(); location.hash = "today"; setTimeout(() => toast("Workout saved"), 60);
}

// ── REST TIMER ───────────────────────────────────────
// In a workout the timer IS the dock's big button. The card (#rest) shows for timed holds, and when you're resting
// but looking at another tab.
const rest = { on: false, kind: "Rest", end: 0, total: 0, fired: false, t: null, lastSec: null }, RC = 2 * Math.PI * 27;
function restCard() {
  const c = $("#rest"), away = rest.kind === "Rest", show = rest.on && (!away || view !== "workout");
  c.classList.toggle("on", show); if (show && away) c.classList.add("mini");
  document.body.classList.toggle("holding", show && !away); restRoom();
}
// Outside a workout the card sits above the tab bar, and the page gets that much room at the bottom, so it covers nothing.
function restRoom() {
  const c = $("#rest"), outside = c.classList.contains("on") && view !== "workout", bar = outside && !document.body.classList.contains("focus") && $("#tabs"), above = bar ? bar.offsetHeight + 8 : 0;
  c.style.setProperty("--above", `${above}px`);
  document.body.style.setProperty("--restroom", outside ? `${c.offsetHeight + above + 12}px` : "0px");
}
// the green line under the time: one long animation the phone runs on its own, so it never steps
function restLine() {
  dk.fill.getAnimations().forEach((x) => x.cancel());
  const left = Math.max(0, rest.end - Date.now()), from = Math.min(1, left / (rest.total * 1000));
  dk.fill.animate([{ transform: `scaleX(${from})` }, { transform: "scaleX(0)" }], { duration: Math.max(1, left), fill: "forwards", easing: "linear" });
}
function startRest(sec, label, kind = "Rest") {
  unlockAudio(); Object.assign(rest, { on: true, kind, end: Date.now() + sec * 1000, total: sec, fired: false, lastSec: null });
  $("#restLab").textContent = label; $("#restKind").textContent = kind; $("#restSay").textContent = ""; $(".rskip").textContent = "Skip";
  const c = $("#rest"); c.dataset.kind = kind.toLowerCase(); c.classList.remove("go", "mini"); restCard();
  clearInterval(rest.t); rest.t = setInterval(restTick, 200); restTick(); restLine();
}
function restTick() {
  const left = (rest.end - Date.now()) / 1000, sec = Math.ceil(left), txt = left > 0 ? mmss(sec) : "Go";
  if (dk.time.textContent !== txt) dk.time.textContent = $("#restT").textContent = txt;
  // the last three seconds tap, pulse and shake the bar, so you can look away and still know
  if (left > 0 && sec <= 3 && sec !== rest.lastSec) {
    rest.lastSec = sec; haptic(); sound("tick", sec); if (rest.kind === "Rest") bend(bar.to, 0.7);
    if (!calm()) [dk.time, $("#restT")].forEach((t) => t.animate([{ transform: "scale(1.12)" }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.2, .8, .2, 1)" }));
  }
  $("#restArc").style.strokeDashoffset = RC * Math.max(0, Math.min(1, 1 - left / rest.total));
  if (left > 0 || rest.fired) return;
  rest.fired = true; clearInterval(rest.t);
  $("#restSay").textContent = `${rest.kind} done. ${$("#restLab").textContent}.`;
  if (left > -5) { sound("go"); haptic(); setTimeout(haptic, 180); } // back from another app long after: no late clang
  if (rest.kind === "Rest" && view === "workout") return stopRest();
  $(".rskip").textContent = "Done"; $("#rest").classList.add("go"); setTimeout(() => { if (rest.fired && rest.on) stopRest(); }, 8000);
}
function stopRest() { clearInterval(rest.t); rest.on = rest.fired = false; $("#rest").classList.remove("go"); restCard(); if (view === "workout") updDock(); }
// Waking the audio up on a tap never takes over: it stays "ambient", so your music keeps playing.
// Only "Play in silent mode" switches to "playback" (iOS pauses other apps for that), and only for the moment a sound plays.
const unlockAudio = () => { Snd.route(false); Snd.unlock(); }, sound = (name, n) => { if (get().settings.sound) { const loud = get().settings.silent === true; Snd.route(loud); Snd.play(name, n); if (loud) Snd.release({ tick: 200, go: 1100, pr: 2000, finish: 2500 }[name] || 1500); } };
// iOS 18+ gives a haptic tap when a switch control toggles; Android uses vibrate.
// iOS buzzes when a switch toggles, so tap a hidden one; then hand focus back so VoiceOver and keyboards keep their place
function haptic() { try { navigator.vibrate?.(12); const f = document.activeElement, h = $("#hap"); h?.click(); if (h?.contains(document.activeElement)) { if (f && f !== document.body) f.focus({ preventScroll: true }); else document.activeElement.blur(); } } catch {} }
let lock = null;
async function wake(on) {
  try {
    if (on && get().settings.wake && "wakeLock" in navigator && !lock) { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => (lock = null)); }
    if (!on && lock) { await lock.release(); lock = null; }
  } catch {}
}

// ── ROUTINE ──────────────────────────────────────────
// ── ROUTINES: a morning you're walked through, not a checklist ──
// Guided mode shows one exercise at a time. "3 × 20 s / side" becomes 6 steps (3 sets, left and right). Timed holds
// count themselves in (3, 2, 1), hold, then roll into the other side or the next set on their own.
// A timed exercise can set its own breaks in plan.js: lead (get ready), swap (switch sides), gap (between sets), in seconds.
const stepsOf = (e) => { const m = String(e.reps || "").match(/^(\d+)\s*[×x]/), sets = m ? +m[1] : 1, sides = /\/\s*side|each side|per side/i.test(e.reps || "") ? 2 : 1; return { sets, sides, n: sets * sides }; };
const repsOnly = (e) => String(e.reps || "").replace(/^\d+\s*[×x]\s*/, "").replace(/\s*\/\s*side|\s*each side/i, "") || "Go";
let rf = null; // guided state: { key, i, step, phase: "idle" | "lead" | "hold" | "gap", end, t0 }
function rfStart(key) { rf = { key, i: 0, step: 0, phase: "idle", t0: Date.now() }; const S = plan().sessions[key], ticks = get().checks[`${iso()}:${key}`] || []; const first = S.ex.findIndex((e) => !ticks.includes(e.id)); rf.i = first < 0 ? 0 : first; render(); }
function rfTickEx() { const S = plan().sessions[rf.key], e = S.ex[rf.i], k = `${iso()}:${rf.key}`, list = new Set(get().checks[k] || []); list.add(e.id); get().checks[k] = [...list]; save(); }
function rfAdvance() {
  const S = plan().sessions[rf.key], e = S.ex[rf.i], st = stepsOf(e);
  rf.step++; haptic();
  if (rf.step >= st.n) {
    rfTickEx(); clearInterval(rf.timer); rf.phase = "idle";
    const ticks = get().checks[`${iso()}:${rf.key}`] || [], nx = S.ex.findIndex((x, k) => k > rf.i && !ticks.includes(x.id));
    const out = $(".rflow .rfex"); out?.classList.add("leaving");
    setTimeout(() => { if (nx < 0) { rf.phase = "done"; } else { rf.i = nx; rf.step = 0; } render(); $(".rflow .rfex")?.classList.add("arrive"); }, calm() ? 0 : 320);
    return;
  }
  // timed: roll into the next side or set after a short breather
  if (e.secs) { rfPhase("gap", st.sides === 2 && rf.step % 2 === 1 ? e.swap ?? 5 : e.gap ?? 15); } else { rf.phase = "idle"; rfDraw(); }
}
function rfPhase(phase, secs) {
  rf.phase = phase; rf.end = Date.now() + secs * 1000; rf.len = secs; rf.last = null; clearInterval(rf.timer);
  unlockAudio(); rf.timer = setInterval(rfTime, 100); rfTime(); rfDraw();
}
function rfTime() {
  if (!rf || view !== "routine") return clearInterval(rf?.timer);
  const left = (rf.end - Date.now()) / 1000, sec = Math.ceil(left), e = plan().sessions[rf.key].ex[rf.i];
  const ring = $("#rfArc"), t = $("#rfT"); if (ring) ring.style.strokeDashoffset = (2 * Math.PI * 92 * (1 - Math.max(0, left) / rf.len)).toFixed(1);
  if (t) t.textContent = rf.phase === "lead" ? Math.max(1, sec) : mmss(Math.max(0, sec));
  if (sec !== rf.last && sec <= 3 && sec > 0) { rf.last = sec; haptic(); sound("tick", sec); t?.classList.remove("tickp"); void t?.offsetWidth; t?.classList.add("tickp"); }
  if (left <= 0) { clearInterval(rf.timer); if (rf.phase === "lead" || rf.phase === "gap") { sound("go"); rfPhase("hold", e.secs); } else if (rf.phase === "hold") { sound("go"); rfAdvance(); } }
}
function rfDraw() { const b = $("#rfBody"); if (b) b.innerHTML = rfBodyHTML(); }
function rfBodyHTML() {
  const S = plan().sessions[rf.key], e = S.ex[rf.i], st = stepsOf(e), side = st.sides === 2 ? (rf.step % 2 ? "Right side" : "Left side") : "", set = Math.floor(rf.step / st.sides) + 1;
  const dots = `<div class="rfdots" aria-label="Set ${set} of ${st.sets}">${Array.from({ length: st.sets }, (_, si) => `<span>${Array.from({ length: st.sides }, (_, sd) => { const k = si * st.sides + sd; return `<i class="${k < rf.step ? "on" : k === rf.step ? "cur" : ""}"></i>`; }).join("")}</span>`).join("")}</div>`;
  const where = `${st.sets > 1 ? `Set ${set} of ${st.sets}` : ""}${side ? `${st.sets > 1 ? ", " : ""}${side.toLowerCase()}` : ""}`;
  const C = 2 * Math.PI * 92;
  if (e.secs) {
    const phase = rf.phase, lab = phase === "lead" ? "Get ready" : phase === "gap" ? (st.sides === 2 && rf.step % 2 ? "Switch sides" : "Rest") : phase === "hold" ? "Hold" : "Ready";
    return `${dots}<div class="rfring ph-${phase}"><svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="92" class="tr"/><circle id="rfArc" cx="100" cy="100" r="92" class="ar" style="stroke-dasharray:${C.toFixed(1)};stroke-dashoffset:${phase === "idle" ? 0 : C.toFixed(1)}"/></svg>
      <div class="rfin"><span class="rfk">${lab}</span><b class="plate" id="rfT">${phase === "idle" ? mmss(e.secs) : ""}</b><span class="rfw">${esc(where)}</span></div></div>
      ${phase === "idle" ? `<button class="btn chalk block big" data-act="rf-go">Start ${side ? side.toLowerCase() : "the hold"}</button>` : `<button class="btn block big" data-act="rf-pause">${phase === "hold" ? "End this hold early" : "Start now"}</button>`}`;
  }
  return `${dots}<div class="rfreps"><b class="plate">${esc(repsOnly(e))}</b><span>${esc(where || "One round")}</span></div>
    <button class="btn chalk block big" data-act="rf-next">${rf.step + 1 >= st.n ? "Done with this one" : `Done${side ? `, ${side === "Left side" ? "now the right" : "next set"}` : ", next set"}`}</button>`;
}
function rfStreak() {
  const D = get(); let n = 0;
  for (let i = 0; i < 60; i++) { const d = new Date(); d.setDate(d.getDate() - i); const ds = iso(d), am = L.dayPlan(ds).am; if (!am) continue; const S = plan().sessions[am]; const t = D.checks[`${ds}:${am}`] || []; if (S && t.length >= S.ex.length) n++; else if (i > 0) break; }
  return n;
}
function routineFlowHTML(S) {
  if (rf.phase === "done") {
    const mins = Math.max(1, Math.round((Date.now() - rf.t0) / 6e4)), streak = rfStreak(), r = B.readiness(), day = L.dayPlan(iso()), lift = day.lift ? plan().sessions[day.lift] : null;
    return `<section class="rfdone"><div class="rfcheck">${I.check}</div><h1>Morning done</h1><p class="fog">${esc(S.title)} in ${mins} min.</p>
      <div class="rfstats">${streak > 0 ? `<div><b class="plate">${streak}</b><span>day${streak > 1 ? "s" : ""} in a row</span></div>` : ""}${r ? `<div><b class="plate">${r.score}</b><span>recovery</span></div>` : ""}</div>
      ${lift ? `<p class="rfnext"><span class="breath" aria-hidden="true"></span>${esc(lift.title)} is next. ${r?.key === "ready" ? "You're set up well for it." : "Keep it controlled today."}</p>` : ""}
      <button class="btn chalk block big" data-act="rf-close">Back to Today</button></section>`;
  }
  const e = S.ex[rf.i];
  return `<header class="top rfhead"><button class="orb glass" data-act="rf-exit" aria-label="Leave guided mode">${I.x}</button><div class="rfsegs">${S.ex.map((x, k) => `<i class="${k < rf.i || (get().checks[`${iso()}:${rf.key}`] || []).includes(x.id) ? "on" : k === rf.i ? "cur" : ""}"></i>`).join("")}</div></header>
    <section class="rfex"><div class="nk">${esc(S.title)}, ${rf.i + 1} of ${S.ex.length}</div><h1 class="rfname">${esc(e.name)}</h1><p class="fog rfreps0">${esc(e.reps || "")}</p>
      <div id="rfBody" class="rfbody">${rfBodyHTML()}</div>
      <button class="link" data-act="rf-skip">Skip this one</button></section>`;
}
// a morning greeting that knows how you slept
function amHello(S) {
  const h = new Date().getHours(), ss = B.sleepScore(), r = B.readiness();
  const hi = h < 12 ? "Good morning." : h < 18 ? "Good afternoon." : "Good evening.";
  const bits = [ss ? `Sleep ${ss.score}` : null, r ? `recovery ${r.score}` : null].filter(Boolean).join(", ");
  return `<p class="amhello"><b>${hi}</b> ${bits ? `${bits}. ` : ""}${r?.key === "low" ? "Go gently, this is about moving well." : h < 12 ? "Wake the body up before the day starts." : "A few easy minutes still count."}</p>`;
}
VIEWS.routine = () => {
  const S = plan().sessions[arg]; if (!S) return `<div class="empty">That routine isn't in your plan.</div>`;
  if (rf && rf.key === arg) return `<div class="rflow">${routineFlowHTML(S)}</div>`;
  const ticks = get().checks[`${iso()}:${arg}`] || [], left = S.ex.length - ticks.length;
  const mins = S.sub?.match(/(\d+)\s*min/)?.[1];
  return `<header class="top"><button class="orb glass" data-act="back" aria-label="Back">${I.back}</button><span class="count" id="rcount">${ticks.length} of ${S.ex.length}</span></header>
    <div class="date" style="margin-left:4px">${esc(S.sub || "")}</div><h1 style="margin:0 4px 8px">${esc(S.title)}</h1>
    ${/morning/i.test(S.sub || "") ? amHello(S) : ""}${S.tip ? `<p class="fog" style="margin:0 4px 14px">${esc(S.tip)}</p>` : ""}
    ${left ? `<button class="btn chalk block big rfstart" data-act="rf-start">${ticks.length ? "Continue guided" : "Start guided"}<small>${S.ex.length} exercises${mins ? `, about ${mins} min` : ""}</small></button>` : `<p class="amdone">${I.check} All done today.</p>`}
    <div class="sec">Or tick them off</div>
    <div class="list">${S.ex.map((e) => `<div class="check" role="checkbox" tabindex="0" aria-checked="${ticks.includes(e.id)}" data-act="rtick" data-id="${esc(e.id)}"><span class="box">${I.check}</span><span class="grow"><span class="nm">${esc(e.name)}</span><br><span class="rp">${esc(e.reps || "")}</span></span>${e.secs ? `<button class="timer-btn" data-act="hold" data-v="${e.secs}" data-n="${esc(e.name)}">${mmss(e.secs)}</button>` : ""}</div>`).join("")}</div>`;
};

// ── HEALTH: four scores as rings (Sleep, Recovery, Strain) and the Energy bank ──
// Recovery is the big centre ring because it decides the day; Sleep feeds it, Strain spends it. The Energy bank is
// a line through your day rather than a fourth ring: it's the one score that changes hour to hour.
const SC = { sleep: "var(--dusk)", strain: "var(--ember)", energy: "var(--chalk)" };
const recCol = (r) => (r ? COL[BAND[r.key]] : "var(--dim)");
// a ring: faint track, optional target band (strain), the value arc with a glowing tip
let ringId = 0;
function ringSVG(v, { size = 100, w = 9, color = "var(--chalk)", band = null, max = 100, cls = "" } = {}) {
  const r = (size - w) / 2 - 2, c = 2 * Math.PI * r, p = v == null ? 0 : Math.max(0, Math.min(1, v / max)), off = c * (1 - (p > 0 && p < 0.06 ? 0.002 : p)), id = `rg${++ringId}`, h = size / 2;
  const ang = -Math.PI / 2 + p * 2 * Math.PI, tx = size / 2 + r * Math.cos(ang), ty = size / 2 + r * Math.sin(ang);
  const bandArc = band ? (() => { const a0 = band[0] / max, a1 = band[1] / max; return `<circle class="rband" cx="${size / 2}" cy="${size / 2}" r="${r}" style="stroke-dasharray:${(c * (a1 - a0)).toFixed(1)} ${c.toFixed(1)};stroke-dashoffset:${(-c * a0).toFixed(1)};stroke-width:${(w * 0.34).toFixed(1)}"/>`; })() : "";
  // the arc deepens from a pale start to full colour at the tip, and a faint glow of the same colour fills the face
  return `<svg class="rsvg ${cls}" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true" style="--rc:${color};--c:${c.toFixed(1)};--off:${off.toFixed(1)}">
    <defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${size}" y1="0" x2="0" y2="${size}"><stop offset="0" style="stop-color:color-mix(in srgb, var(--rc) 55%, #fff)"/><stop offset="1" style="stop-color:var(--rc)"/></linearGradient>
      <radialGradient id="${id}f"><stop offset="0" style="stop-color:var(--rc);stop-opacity:${v == null ? 0 : (0.05 + p * 0.13).toFixed(2)}"/><stop offset="1" style="stop-color:var(--rc);stop-opacity:0"/></radialGradient></defs>
    <circle class="rface" cx="${h}" cy="${h}" r="${(r - w / 2 - 1).toFixed(1)}" fill="url(#${id}f)"/>
    <g transform="rotate(-90 ${h} ${h})"><circle class="rtrack" cx="${h}" cy="${h}" r="${r}" style="stroke-width:${w}"/>${bandArc}
    ${v == null ? "" : `<circle class="rarc" cx="${h}" cy="${h}" r="${r}" style="stroke-width:${w};stroke-dasharray:${c.toFixed(1)};stroke:url(#${id})"/>`}</g>
    ${v == null || p < 0.05 ? "" : `<circle class="rtip" cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="${w / 2 + 1.5}"/>`}</svg>`;
}
function scoresNow(date = iso()) {
  return { sleep: B.sleepScore(date), rec: B.readiness(date), strain: B.strain(date), energy: B.energy(date) };
}
// the energy line across today: solid up to now, dashed to bedtime, a dot where you are
function energyLine(e, W = 320, Hh = 84, pad = 6) {
  const t0 = e.wake, t1 = e.bed, X = (t) => pad + ((t - t0) / (t1 - t0)) * (W - pad * 2), Y = (v) => pad + (1 - v / 100) * (Hh - pad * 2);
  const past = e.curve.filter((p) => p.past), fut = e.curve.filter((p) => !p.past);
  const nowPt = { t: Math.min(Math.max(e.nowT, t0), t1), v: e.now };
  const path = (pts) => pts.map((p, i) => `${i ? "L" : "M"}${X(p.t).toFixed(1)} ${Y(p.v).toFixed(1)}`).join(" ");
  const pastPts = [...past, nowPt], futPts = [nowPt, ...fut];
  const area = pastPts.length > 1 ? `${path(pastPts)} L${X(nowPt.t).toFixed(1)} ${Hh} L${X(t0).toFixed(1)} ${Hh} Z` : "";
  return `<svg class="eline" viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="egrad" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#f5f3ee" stop-opacity=".28"/><stop offset="1" stop-color="#f5f3ee" stop-opacity="0"/></linearGradient></defs>
    ${area ? `<path class="earea" d="${area}" fill="url(#egrad)"/>` : ""}
    ${pastPts.length > 1 ? `<path class="epast" d="${path(pastPts)}"/>` : ""}${futPts.length > 1 ? `<path class="efut" d="${path(futPts)}"/>` : ""}
    ${e.nowT > t0 && e.nowT < t1 ? `<circle class="enow" cx="${X(nowPt.t).toFixed(1)}" cy="${Y(nowPt.v).toFixed(1)}" r="4.5"/>` : ""}</svg>`;
}
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(":00", "").replace(" ", "").toLowerCase();
// one sentence that ties the four together, in Atlas's voice
function healthRead(S) {
  const { rec, strain: st } = S; if (!rec) return "Connect your Watch and the rings fill in on their own.";
  const today = iso(), lifted = L.lifts().some((s) => s.date === today), planned = !!L.dayPlan(today).lift;
  if (st.where === "under") return lifted || !planned ? (st.target[0] - st.pct <= 12 ? "A little under today's range, so an easy walk is plenty." : "Under today's range, so you've got room for more if you feel like it.") : "Today's workout is what fills the rest of your range.";
  return st.where === "in" ? "Right in today's range, so this is a good place to stop." : "Past today's range, so keep the rest of the day easy.";
}
// "+4" / "−6" against yesterday, so you can see which way it's going
function vsYesterday(kind, now, date) {
  if (now == null) return ""; const y = addDays(date, -1), was = kind === "sleep" ? B.sleepScore(y)?.score : B.readiness(y)?.score;
  if (was == null) return ""; const d = Math.round(now - was); if (Math.abs(d) < 2) return `<i class="rdelta" title="Same as yesterday">No change</i>`;
  return `<i class="rdelta ${d > 0 ? "up" : "down"}" title="${d > 0 ? "Up" : "Down"} ${Math.abs(d)} from yesterday" aria-label="${d > 0 ? "up" : "down"} ${Math.abs(d)} from yesterday"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="${d > 0 ? "M5 2v6M2 5l3-3 3 3" : "M5 8V2M2 5l3 3 3-3"}"/></svg>${Math.abs(d)}</i>`;
}
function ringsHero(date = iso()) {
  const S = scoresNow(date), { sleep, rec, strain: st, energy: e } = S;
  const dS = vsYesterday("sleep", sleep?.score, date), dR = vsYesterday("rec", rec?.score, date), gap = dS || dR ? `<i class="rdelta" style="visibility:hidden" aria-hidden="true">0</i>` : ""; // keeps the three rings level when only some have a change to show
  const cell = (key, big, v, color, label, sub, extra = {}) => `<a class="rcell ${big ? "big" : ""}" href="#score/${key}" aria-label="${label} ${v ?? "not yet"}">
    <span class="rwrap">${ringSVG(v, { size: big ? 148 : 104, w: big ? 12 : 9, color, ...extra })}<b class="plate rnum"${v != null ? ` data-count="${v}"` : ""}>${v ?? "–"}</b></span>
    <span class="rlab">${label}</span><span class="rsub">${sub}</span>${extra.delta || gap}</a>`;
  return `<section class="rings3">
      ${cell("sleep", false, sleep?.score ?? null, SC.sleep, "Sleep", sleep ? esc(sleep.band || "") : "No data", { delta: dS })}
      ${cell("recovery", true, rec?.score ?? null, recCol(rec), "Recovery", rec ? esc(rec.t) : "Check in", { delta: dR })}
      ${cell("strain", false, st.pct, SC.strain, "Strain", `Aim ${st.target[0]}–${st.target[1]}`, { band: st.target })}
    </section>
    <a class="ebank" href="#score/energy"><div class="ehead"><span class="rlab">Energy bank</span><b class="plate" data-count="${e.now}">${e.now}</b><span class="rsub">about ${e.atBed} by bedtime</span></div>${energyLine(e)}
      <div class="eaxis"><span>${clock(e.wake)}</span><span>now</span><span>${clock(e.bed)}</span></div></a>
    <a class="coachline top hpill" href="#coach"><span class="breath" aria-hidden="true"></span><p><span class="who">Atlas</span>${esc(healthRead(S))}</p><span class="chev">${I.chev}</span></a>`;
}
// small rings for Today
function miniRings(date = iso()) {
  const S = scoresNow(date), m = (key, v, color, label, extra = {}) => `<a class="mring" href="#score/${key}"><span class="rwrap">${ringSVG(v, { size: 76, w: 7.5, color, ...extra })}<b class="plate">${v ?? "–"}</b></span><span>${label}</span></a>`;
  return `<div class="minirings">${m("sleep", S.sleep?.score ?? null, SC.sleep, "Sleep")}${m("recovery", S.rec?.score ?? null, recCol(S.rec), "Recovery")}${m("strain", S.strain.pct, SC.strain, "Strain", { band: S.strain.target })}${m("energy", S.energy.now, SC.energy, "Energy")}</div>`;
}
// 14 days as bars
function histBars(kind, color) {
  const h = B.scoreHistory(kind, 14), mx = 100, today = iso();
  return `<div class="hbars" role="img" aria-label="Last 14 days">${h.map((d, i) => `<span class="${d.date === today ? "today" : ""}"><i style="height:${d.v == null ? 0 : Math.max(4, d.v)}%;background:${d.v == null ? "transparent" : color};--k:${i}"></i><em>${d.v ?? ""}</em><small>${"SMTWTFS"[parse(d.date).getDay()]}</small></span>`).join("")}</div>`;
}
const STAGE = { a: ["Awake", "var(--steady)"], r: ["REM", "#7fd3ff"], c: ["Core", "var(--dusk)"], d: ["Deep", "#4b47c9"] };
function hypnogram(sl) {
  const total = sl.hyp.reduce((m, x) => Math.max(m, x[0] + x[1]), 1), rows = ["a", "r", "c", "d"];
  return `<div class="hyp"><div class="hrows">${rows.map((k) => `<span>${STAGE[k][0]}</span>`).join("")}</div><svg viewBox="0 0 300 120" preserveAspectRatio="none" aria-hidden="true">
    ${rows.map((k, i) => `<line x1="0" x2="300" y1="${i * 30 + 15}" y2="${i * 30 + 15}"/>`).join("")}
    ${sl.hyp.map(([s, d, k], i) => `<rect style="--k:${i}" x="${(s / total * 300).toFixed(1)}" y="${rows.indexOf(k) * 30 + 6}" width="${Math.max(1.2, d / total * 300).toFixed(1)}" height="18" rx="3" fill="${STAGE[k][1]}"/>`).join("")}</svg>
    <div class="htimes"><span>${clock(sl.on)}</span><span>${clock(sl.off)}</span></div></div>`;
}
VIEWS.score = () => {
  const k = arg || "recovery", date = iso(), S = scoresNow(date);
  const head = (title, v, color, sub, extra = {}) => `<header class="top"><button class="orb glass" data-act="back" aria-label="Back">${I.back}</button><span class="date">${parse(date).toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" })}</span></header>
    <div class="shero"><span class="rwrap">${ringSVG(v, { size: 216, w: 16, color, ...extra })}<b class="plate rnum"${v != null ? ` data-count="${v}"` : ""}>${v ?? "–"}</b></span><h1>${title}</h1><p class="fog">${sub}</p></div>`;
  const tabsRow = `<div class="seg glass pill sctabs" role="tablist">${[["sleep", "Sleep"], ["recovery", "Recovery"], ["strain", "Strain"], ["energy", "Energy"]].map(([a, b]) => `<a href="#score/${a}" data-act="score-go" data-v="${a}" role="tab" aria-selected="${a === k}" ${a === k ? 'aria-current="page"' : ""}>${b}</a>`).join("")}</div>`;
  const parts = (list) => `<div class="sparts">${list.map((p) => `<div><span class="pk">${esc(p.k)}<br><small>${esc(p.d)}</small></span><span class="pm"><i style="width:${Math.round((p.v / p.max) * 100)}%"></i></span><b class="plate">${Math.round(p.v)}<small>/${p.max}</small></b></div>`).join("")}</div>`;
  let x = "";
  if (k === "sleep") {
    const s = S.sleep, h = B.healthOn(date) || {};
    x += head("Sleep", s?.score ?? null, SC.sleep, s ? `${s.band}${s.apple ? ", from Apple" : s.est ? ", estimated from hours only" : ""}` : "No sleep data for last night yet");
    x += tabsRow;
    if (s?.sl) x += `<div class="sec">Last night</div>${s.sl.hyp ? hypnogram(s.sl) : ""}<div class="stages">${["d", "c", "r", "a"].map((q) => { const m = s.sl[{ d: "deep", c: "core", r: "rem", a: "awake" }[q]]; return `<div><i style="background:${STAGE[q][1]}"></i><span>${STAGE[q][0]}</span><b class="plate">${B.dur(m)}</b><small>${Math.round((m / Math.max(1, s.sl.asleep + s.sl.awake)) * 100)}%</small></div>`; }).join("")}</div>`;
    if (s?.parts?.length) x += `<div class="sec">How it's scored</div>${parts(s.parts)}`;
    x += `<div class="sec">Last 14 nights</div>${histBars("sleep", SC.sleep)}`;
    x += `<div class="sec">Match Apple's number</div><div class="applerow"><p class="fog sm">Apple doesn't let any app read its Sleep Score, so Rep rebuilds it from the same data. If Health shows a different number for last night, type it here. Rep uses it for that night and learns the gap for the others${s?.cal?.n ? ` (calibrated on ${s.cal.n} night${s.cal.n > 1 ? "s" : ""} so far)` : ""}.</p>
      <div class="row"><input id="appleSleep" class="field applein" type="number" inputmode="numeric" min="0" max="100" placeholder="Apple's score" value="${h.apple ?? ""}"><button class="btn" data-act="apple-sleep">Save</button></div></div>`;
  } else if (k === "recovery") {
    const r = S.rec;
    x += head("Recovery", r?.score ?? null, recCol(r), r ? esc(r.d) : "Check in or connect your Watch to get a score");
    x += tabsRow;
    if (r) x += `<div class="sec">What's behind it</div><p class="xs fog" style="margin:-4px 4px 10px">Built from ${r.signals} of 5 signals${r.confidence === "low" ? ". One signal can't carry a score on its own, so it's pulled toward neutral until there's more." : "."}</p><div class="sparts">${r.parts.map((p) => `<div><span class="pk">${esc(p.k)}<br><small>${esc(p.d)}</small></span><span class="pm"><i style="width:${Math.round(p.s ?? 0)}%;background:${p.s == null ? "transparent" : COL[toneOf(p.s)]}"></i></span><b class="plate">${esc(p.v)}</b></div>`).join("")}</div>`;
    x += `<div class="stack"><button class="btn block" data-act="checkin-only">Update soreness</button></div>`;
    const tm = B.tomorrow(date), st = L.strengthToday(date);
    if (tm || st) x += `<div class="sec">What it predicts</div><dl class="meaning">${st ? `<div><dt>Today: ${st.pct > 0 ? "+" : ""}${Math.round(st.pct * 100)}% strength</dt><dd>${st.learned ? `Learned from your own ${st.n} lift days.` : `A starting guess until 6 lift days with Watch data (you have ${st.n}).`} Predicted reps in your workout use it.</dd></div>` : ""}${tm ? `<div><dt>Tomorrow: ${tm.usual.score}${tm.best.score > tm.usual.score ? ` or ${tm.best.score}` : ""}</dt><dd>${tm.best.score > tm.usual.score ? `${tm.usual.score} on your usual ${B.hm(tm.usualMin)} of sleep, ${tm.best.score} if you get ${B.hm(tm.targetMin)}.` : `Sleeping like you have been keeps you at ${tm.usual.score}.`}</dd></div>` : ""}</dl>`;
    x += `<div class="sec">Last 14 days</div>${histBars("recovery", "var(--fresh)")}`;
  } else if (k === "strain") {
    const st = S.strain;
    x += head("Strain", st.pct, SC.strain, st.where === "under" ? `Room for ${st.target[0] - st.pct} more today` : st.where === "in" ? "Right in today's range" : "Past today's range", { band: st.target });
    x += tabsRow;
    x += `<div class="srange"><span class="rlab">Today's range</span><b class="plate">${st.target[0]}–${st.target[1]}</b><span class="rsub">Set by your recovery</span></div>`;
    x += `<div class="sec">What added strain</div>${st.parts.length ? `<div class="sparts flat">${st.parts.map((p) => `<div><span class="pk">${esc(p.k)}</span><span class="pm"><i style="width:${Math.min(100, Math.round((p.v / Math.max(1, st.load)) * 100))}%;background:var(--ember)"></i></span><b class="plate">${Math.round(p.v)}</b></div>`).join("")}</div>` : `<p class="fog sm pad">Nothing yet today. Lifts, practices and Watch activity add to it.</p>`}`;
    x += `<div class="sec">Last 14 days</div>${histBars("strain", SC.strain)}`;
    if (!st.watch) x += `<p class="xs dim" style="margin:10px 6px 0">Only what you log in Rep counts right now. With the Watch Shortcut, walks, games and everything else count too.</p>`;
  } else {
    const e = S.energy;
    x += head("Energy bank", e.now, SC.energy, `About ${e.atBed} by bedtime`);
    x += tabsRow;
    x += `<div class="ebig">${energyLine(e, 340, 150, 8)}<div class="eaxis"><span>Woke ${clock(e.wake)}</span><span>Bed ${clock(e.bed)}</span></div></div>`;
    x += `<dl class="meaning"><div><dt>Started at ${e.start}</dt><dd>Your morning recovery score is what you wake up with.</dd></div><div><dt>Drains as you go</dt><dd>A little every waking hour, more for hard training. Today's strain is ${S.strain.pct}.</dd></div><div><dt>Refills overnight</dt><dd>Sleep is the only real recharge, which is why tomorrow's start depends on tonight.</dd></div></dl>`;
  }
  return x + `<div style="height:40px"></div>`;
};
after.score = () => {};

// ── BODY ─────────────────────────────────────────────
let bodyMode = "recovery", bodyAll = false;
VIEWS.body = () => {
  const rec = B.recovery(), vol = B.muscleSets(7), date = iso(), ac = B.acwr(date), series = B.loadSeries(28, date), mx = Math.max(1, ...series.map((q) => q.v));
  const sorted = Object.entries(rec).sort((a, b) => a[1].pct - b[1].pct), fresh = sorted.filter(([, v]) => v.pct >= 80).length;
  const busy = sorted.filter(([, v]) => v.pct < 100); // fully recovered muscles only show when you ask
  const fill = bodyMode === "recovery" ? recFill(rec) : volFill(vol);
  const legend = bodyMode === "recovery"
    ? `<span class="row" style="gap:6px"><i class="dot fresh"></i>Recovered</span><span class="row" style="gap:6px"><i class="dot steady"></i>Recovering</span><span class="row" style="gap:6px"><i class="dot drained"></i>Still worked</span>`
    : `<span>Fewer sets</span><span class="volscale" aria-hidden="true"></span><span>More sets</span>`;
  return `<header class="top"><div><div class="date">${parse(date).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}</div><h1>Health</h1></div><button class="orb glass" data-act="watch-sync" aria-label="Get the latest from your Watch"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/></svg></button></header>
    ${ringsHero(date)}
    <div class="sec big">Muscles<span class="fog">${bodyMode === "recovery" ? `${fresh} of ${sorted.length} recovered` : "Hard sets, last 7 days"}</span><a class="orb glass sm" href="#library" aria-label="Exercise library"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 4h4v16H5zM15 4h4v16h-4zM9 8h6M9 16h6"/></svg></a></div>
    <div class="seg glass pill" role="group" style="margin-bottom:12px"><button data-act="body-mode" data-v="recovery" aria-pressed="${bodyMode === "recovery"}">Recovery</button><button data-act="body-mode" data-v="volume" aria-pressed="${bodyMode === "volume"}">This week</button></div>
    <div class="bodymap"><figure>${bodySVG("front", fill, true)}<figcaption>Front</figcaption></figure><figure>${bodySVG("back", fill, true)}<figcaption>Back</figcaption></figure></div>
    <div class="row xs fog" style="justify-content:center;gap:14px;margin-top:12px">${legend}</div><p class="xs dim" style="text-align:center;margin-top:6px">Tap a muscle for details.</p>
    <div class="sec">${bodyMode === "recovery" ? (busy.length ? "Still recovering" : "By muscle") : "Sets by muscle"}${bodyMode === "recovery" && busy.length < sorted.length ? `<button data-act="body-all">${bodyAll ? "Show less" : `Show all ${sorted.length}`}</button>` : ""}</div>
    ${bodyMode === "recovery" && !busy.length && !bodyAll ? `<p class="allfresh"><i class="dot fresh"></i>All ${sorted.length} muscle groups are recovered. Anything's fair game today.</p>` : ""}
    <div class="list">${(bodyMode === "recovery" ? (bodyAll ? sorted : busy) : Object.entries(vol).sort((a, b) => b[1] - a[1]).map(([m, n]) => [m, { n }])).map(([m, v], k) => bodyMode === "recovery"
      ? `<button class="mrow" data-act="muscle" data-v="${m}"><span>${esc(B.MUSCLES[m])}<br><span class="xs fog">${v.last ? `Trained ${ago(v.last)}` : "Not trained in 4 days"}</span></span><span class="meter"><i style="width:${v.pct}%;background:${COL[toneOf(v.pct)]};animation-delay:${k * 40}ms"></i></span><span class="num sm" style="text-align:right">${v.pct}%</span></button>`
      : `<button class="mrow" data-act="muscle" data-v="${m}"><span>${esc(B.MUSCLES[m])}</span><span class="meter"><i style="width:${Math.min(100, (v.n / 16) * 100)}%;background:var(--chalk);animation-delay:${k * 40}ms"></i></span><span class="num sm" style="text-align:right">${Math.round(v.n)}</span></button>`).join("")}</div>
    <div class="sec">Training load, last 4 weeks<button data-act="load-log">Log a session</button></div>
    <div class="pad"><div class="loadbars" aria-label="Daily training load">${series.map((s, i) => `<i class="${i === series.length - 1 ? "today" : s.v ? "on" : ""}" style="height:${(s.v / mx) * 100}%;animation-delay:${i * 18}ms" title="${s.date}"></i>`).join("")}</div>
    <p class="sm fog" style="margin-top:12px">${ac ? `This week is <b style="color:var(--chalk)">${ac.ratio.toFixed(2)}×</b> your 4-week average. ${ac.ratio > 1.5 ? "That's a spike, so ease off for a few days." : ac.ratio < 0.8 ? "Lighter than usual." : "Right in the safe zone of 0.8 to 1.3."}` : "Log lifts and practices to see your load."}</p></div>
    <div class="sec">Apple Health</div>${healthBlock()}`;
};
const recFill = (rec) => (m) => { const p = rec[m]?.pct ?? 100; return { c: COL[toneOf(p)], o: p >= 80 ? 0.45 : p >= 50 ? 0.85 : 1 }; };
const volFill = (vol) => (m) => { const n = vol[m] || 0; return n ? { c: n >= 10 ? "#f5f3ee" : "#c9b8ff", o: Math.min(1, 0.25 + n / 14) } : null; };
function ago(t) { const h = (Date.now() - t) / 36e5; return h < 20 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} day${Math.round(h / 24) > 1 ? "s" : ""} ago`; }
function healthBlock() {
  const date = iso(), h = B.healthOn(date) || {}, url = get().settings.healthUrl;
  const vs = (k, u, lowGood = false) => { const b = B.baseline(k, date); if (!h[k] || !b) return ""; const d = Math.round(h[k] - b), good = lowGood ? d < 0 : d > 0; return `<span class="xs ${d === 0 ? "fog" : good ? "tx-fresh" : "tx-steady"}">${d === 0 ? "at your normal" : `${d > 0 ? "+" : ""}${d} ${u} vs your normal`}</span>`; };
  const row = (label, val, sub) => `<div class="fld"><span>${label}${sub ? `<br>${sub}` : ""}</span><b class="plate">${val}</b></div>`;
  return `<div class="list">
    ${row("Sleep", h.sleep ? B.hm(h.sleep) : "—", h.sleep ? `<span class="xs">${sleepVs(h).replace("sleep<", "on target<")}</span>` : "")}
    ${row("HRV", h.hrv ? Math.round(h.hrv) + " ms" : "—", vs("hrv", "ms"))}
    ${row("Resting heart rate", h.rhr ? Math.round(h.rhr) + " bpm" : "—", vs("rhr", "bpm", true))}
    ${h.protein || h.kcal ? row("Food, from Mist", `${h.protein ? Math.round(h.protein) + "g" : ""}${h.kcal ? ` ${Math.round(h.kcal)}cal` : ""}`, "") : ""}</div>
    <div class="stack"><button class="btn block" data-act="health-edit">Enter today's numbers</button>${url ? `<button class="btn ghost block" data-act="health-pull">Sync now</button>` : `<a class="btn ghost block" href="#watch">Set up Apple Watch auto-sync</a>`}</div>`;
}
// Anatomical map. fill(m) → { c: colour, o: opacity } or null for neutral.
function bodySVG(side, fill, tappable = false) {
  const parts = side === "front" ? FRONT : BACK;
  const paths = parts.map((p) => {
    const f = p.m ? fill(p.m) : null;
    return f ? `<path d="${p.d}" fill="${f.c}" fill-opacity="${f.o}" class="mu"${tappable ? ` data-act="muscle" data-v="${p.m}"` : ""}><title>${esc(B.MUSCLES[p.m])}</title></path>`
      : `<path d="${p.d}" fill="rgba(255,255,255,.09)"${p.m && tappable ? ` data-act="muscle" data-v="${p.m}"` : ""}/>`;
  }).join("");
  return `<svg viewBox="${side === "front" ? FRONT_VB : BACK_VB}" role="img" aria-label="${side} muscle map">${paths}</svg>`;
}
function muscleSheet(m) {
  const rec = B.recovery()[m], sets = Math.round(B.muscleSets(7)[m] || 0), [lo, hi] = [6, 12];
  const exs = Object.entries(EXERCISES).filter(([, e]) => e.muscles.includes(m)).sort((a, b) => a[1].muscles.indexOf(m) - b[1].muscles.indexOf(m));
  const one = () => ({ c: "var(--chalk)", o: 0.95 });
  const only = (k) => (k === m ? one() : null);
  sheet(`<div class="row" style="align-items:center;gap:14px"><div style="width:84px;flex:none">${bodySVG(["glutes", "hamstrings", "calves", "lats", "upperback", "triceps"].includes(m) ? "back" : "front", only)}</div><div><div class="xs fog">Muscle</div><h2 style="font-size:30px">${esc(B.MUSCLES[m])}</h2><p class="fog sm">${rec?.last ? `Trained ${ago(rec.last)}` : "Not trained in 4 days"}</p></div></div>
    <div class="tiles" style="margin-top:16px"><div class="tile"><div class="v plate" style="color:${COL[toneOf(rec?.pct ?? 100)]}">${rec?.pct ?? 100}%</div><div class="k">recovered</div></div><div class="tile"><div class="v plate">${sets}</div><div class="k">sets in 7 days</div></div><div class="tile"><div class="v plate">${lo}-${hi}</div><div class="k">weekly target</div></div></div>
    <div class="sec">Exercises that hit it</div><div class="list">${exs.map(([id, e]) => `<button class="r" data-act="ex-info" data-v="${id}"><span class="grow"><span class="t">${esc(e.name)}</span><br><span class="s">${e.muscles[0] === m ? "Main muscle" : "Helps"}, ${esc(e.equip)}</span></span><span class="chev">${I.chev}</span></button>`).join("")}</div>
    <div class="stack"><button class="btn block" data-act="close">Close</button></div>`);
}

// ── EXERCISE LIBRARY ─────────────────────────────────
let libQ = "", libM = "";
VIEWS.library = () => `<header class="top"><button class="orb glass" data-act="back" aria-label="Back">${I.back}</button></header><div class="date" style="margin-left:4px">${Object.keys(EXERCISES).length} exercises</div><h1 style="margin:0 4px 12px">Exercises</h1>
  <input type="search" class="search glass pill" placeholder="Search exercises" value="${esc(libQ)}" data-act="lib-q" aria-label="Search exercises">
  <div class="hscroll" style="margin-top:10px"><button class="chip" data-act="lib-m" data-v="" aria-pressed="${!libM}">All</button>${Object.entries(B.MUSCLES).map(([k, n]) => `<button class="chip" data-act="lib-m" data-v="${k}" aria-pressed="${libM === k}">${esc(n)}</button>`).join("")}</div>
  <div class="list" id="libList" style="margin-top:12px">${libRows()}</div>`;
function libRows() {
  const q = libQ.toLowerCase();
  const rows = Object.entries(EXERCISES).filter(([, e]) => (!q || e.name.toLowerCase().includes(q)) && (!libM || e.muscles.includes(libM))).sort((a, b) => a[1].name.localeCompare(b[1].name));
  return rows.length ? rows.map(([id, e]) => { const h = L.exerciseHistory(id), best = h.length ? Math.max(...h.map((x) => x.e1rm)) : null; return `<button class="r" data-act="ex-info" data-v="${id}"><span class="grow"><span class="t">${esc(e.name)}</span><br><span class="s">${e.muscles.map((m) => B.MUSCLES[m]).join(", ")}</span></span>${best ? `<span class="count plate" aria-label="Best estimated max ${best} pounds">${best}<small class="fog"> lb max</small></span>` : ""}<span class="chev">${I.chev}</span></button>`; }).join("") : `<p class="empty">No exercises match. Try another word.</p>`;
}
function exInfo(id) {
  const e = EXERCISES[id] || findPlanEx(id); if (!e) return;
  const mus = e.muscles || [], h = L.exerciseHistory(id), last = h.slice(-3).reverse();
  const f = (m) => (m === mus[0] ? { c: "var(--chalk)", o: 0.95 } : mus.includes(m) ? { c: "var(--chalk)", o: 0.45 } : null);
  sheet(`<div class="xs fog">${esc(e.equip || "")}</div><h2 style="font-size:30px;margin-bottom:12px">${esc(e.name)}</h2>
    <div class="bodymap" style="padding:12px 8px 8px"><figure>${bodySVG("front", f)}</figure><figure>${bodySVG("back", f)}</figure></div>
    <p class="sm fog" style="margin-top:10px">Works ${mus.map((m, i) => `<b style="color:var(--chalk)">${esc(B.MUSCLES[m])}</b>${i === 0 ? " most" : ""}`).join(", ")}.</p>
    ${e.cues?.length ? `<div class="sec">Form cues</div><div class="list">${e.cues.map((c) => `<div class="note"><div><p style="color:var(--chalk);margin:0">${esc(c)}</p></div></div>`).join("")}</div>` : ""}
    <div class="sec">Your history</div>${h.length ? `<div class="pad"><div class="row"><div class="grow"><div class="xs fog">Best estimated max</div><div class="plate" style="font-size:34px">${Math.max(...h.map((x) => x.e1rm))}<span class="fog" style="font-size:16px"> lb</span></div></div></div><table class="mini" style="margin-top:8px">${last.map((x) => `<tr><td>${esc(fmt(x.date, { month: "short", day: "numeric" }))}</td><td class="fog">${x.sets.map((s) => `${s.w}×${s.r}`).join(", ")}</td><td>${x.e1rm}</td></tr>`).join("")}</table></div>` : `<p class="fog sm" style="margin:0 6px">Not logged yet.</p>`}
    <div class="stack"><button class="btn block" data-act="close">Close</button></div>`);
}
function findPlanEx(id) { for (const S of Object.values(plan().sessions)) for (const e of S.ex) if (e.id === id) return e; return null; }

// ── WORKOUT BUILDER ──────────────────────────────────
const DAYS = [[1, "Monday"], [2, "Tuesday"], [3, "Wednesday"], [4, "Thursday"], [5, "Friday"], [6, "Saturday"], [0, "Sunday"]];
const clone = (o) => JSON.parse(JSON.stringify(o));
function editPlan() { const D = get(); if (!D.planOverride) D.planOverride = clone(plan()); return D.planOverride; }
VIEWS.builder = () => {
  const P = plan(), lifts = Object.entries(P.sessions).filter(([, S]) => S.kind === "lift"), routines = Object.entries(P.sessions).filter(([, S]) => S.kind !== "lift");
  const opt = (sel, list, none) => `${none ? `<option value="">${none}</option>` : ""}${list.map(([k, S]) => `<option value="${k}" ${sel === k ? "selected" : ""}>${esc(S.title)}</option>`).join("")}`;
  return `<header class="top"><button class="orb glass" data-act="back" aria-label="Back">${I.back}</button></header><h1 style="margin:0 4px 6px">Your plan</h1><p class="fog" style="margin:0 4px 6px">Tap a workout to change its exercises, sets and rest.</p>
    <div class="sec">Workouts<button data-act="bd-new">New workout</button></div><div class="list">${lifts.map(([k, S]) => `<a class="r" href="#edit/${k}"><span class="pip lift"></span><span class="grow"><span class="t">${esc(S.title)}</span><br><span class="s">${S.ex.length} exercises</span></span><span class="chev">${I.chev}</span></a>`).join("")}</div>
    <div class="sec">Routines</div><div class="list">${routines.map(([k, S]) => `<a class="r" href="#edit/${k}"><span class="pip"></span><span class="grow"><span class="t">${esc(S.title)}</span><br><span class="s">${S.ex.length} items</span></span><span class="chev">${I.chev}</span></a>`).join("")}</div>
    <div class="sec">Your week</div><div class="list">${DAYS.map(([d, n]) => { const w = P.week[d] || {}; return `<div class="fld" style="display:grid;grid-template-columns:1fr;gap:8px"><b style="font-weight:600">${n}</b><div class="row" style="gap:8px"><select data-act="wk-lift" data-v="${d}" aria-label="${n} workout" style="flex:1">${w.lift === "weekend" ? `<option value="weekend" selected>Depends on games</option>` : ""}${opt(w.lift, lifts, "No lift")}</select><select data-act="wk-am" data-v="${d}" aria-label="${n} morning routine" style="flex:1">${opt(w.am, routines, "No routine")}</select></div></div>`; }).join("")}</div>
    <div class="stack"><button class="btn ghost block" data-act="plan-edit">Advanced: edit the raw plan</button>${get().planOverride ? `<button class="btn danger block" data-act="plan-reset">Go back to the default plan</button>` : ""}</div>`;
};
let bd = null;
VIEWS.edit = () => {
  const P = plan(); if (!bd || bd.key !== arg) { const S = P.sessions[arg]; if (!S) return `<p class="empty">That workout doesn't exist.</p>`; bd = { key: arg, S: clone(S) }; }
  const S = bd.S, lift = S.kind === "lift";
  return `<header class="top"><button class="orb glass" data-act="bd-cancel" aria-label="Back">${I.back}</button><button class="btn chalk" style="min-height:44px;padding:0 22px" data-act="bd-save">Save</button></header>
    <input class="titlein" value="${esc(S.title)}" data-act="bd-title" aria-label="Workout name">
    <input class="subin" value="${esc(S.sub || "")}" data-act="bd-sub" placeholder="Short description" aria-label="Description">
    <div style="display:grid;gap:10px;margin-top:14px">${S.ex.map((e, i) => `<div class="bx ${e.ss && S.ex[i + 1] ? "ss" : ""}"><div class="row"><button class="grow t" style="text-align:left;font-weight:650;font-size:17px" data-act="ex-info" data-v="${esc(e.id)}">${esc(e.name)}</button><button class="mini-btn" data-act="bd-up" data-v="${i}" aria-label="Move up" ${i ? "" : "disabled"}>↑</button><button class="mini-btn" data-act="bd-down" data-v="${i}" aria-label="Move down" ${i < S.ex.length - 1 ? "" : "disabled"}>↓</button><button class="mini-btn" data-act="bd-del" data-v="${i}" aria-label="Remove ${esc(e.name)}">${I.x}</button></div>
      ${lift ? `<div class="bxrow"><label>Sets<span class="mini-step"><button data-act="bd-sets" data-i="${i}" data-v="-1" aria-label="Fewer sets">−</button><b class="plate">${e.sets}</b><button data-act="bd-sets" data-i="${i}" data-v="1" aria-label="More sets">+</button></span></label>
        <label>Reps<input value="${esc(e.reps)}" data-act="bd-reps" data-i="${i}" aria-label="Reps"></label>
        <label>Rest<span class="mini-step"><button data-act="bd-rest" data-i="${i}" data-v="-15" aria-label="Less rest">−</button><b class="plate">${mmss(e.rest || 0)}</b><button data-act="bd-rest" data-i="${i}" data-v="15" aria-label="More rest">+</button></span></label></div>
        ${i < S.ex.length - 1 ? `<button class="sslink" data-act="bd-ss" data-v="${i}" aria-pressed="${!!e.ss}">${e.ss ? "Superset with the next exercise" : "Make a superset with the next exercise"}</button>` : ""}` : `<div class="bxrow"><label>Amount<input value="${esc(e.reps || "")}" data-act="bd-reps" data-i="${i}" aria-label="Amount"></label></div>`}</div>`).join("")}</div>
    <div class="stack"><button class="btn block" data-act="bd-add">Add exercise</button>${arg.startsWith("custom-") ? `<button class="btn danger block" data-act="bd-remove">Delete this workout</button>` : ""}</div><div style="height:40px"></div>`;
};
function pickerSheet() {
  sheet(`<h2 style="font-size:26px">Add exercise</h2><input type="search" class="search glass pill" placeholder="Search" data-act="pick-q" style="margin-top:12px" aria-label="Search exercises"><div class="list" id="pickList" style="margin-top:10px">${pickRows("")}</div><div class="stack"><button class="btn ghost block" data-act="close">Cancel</button></div>`);
}
function pickRows(q) { return Object.entries(EXERCISES).filter(([, e]) => !q || e.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([id, e]) => `<button class="r" data-act="bd-pick" data-v="${id}"><span class="grow"><span class="t">${esc(e.name)}</span><br><span class="s">${e.muscles.map((m) => B.MUSCLES[m]).join(", ")}</span></span><span class="chev">+</span></button>`).join(""); }

// ── PROGRESS ─────────────────────────────────────────
let pickEx = null;
VIEWS.progress = () => {
  const date = iso(), cyc = L.cycleInfo(date), exs = L.loggedExercises(), rc = B.recap(date);
  if (!pickEx || !exs.some((e) => e.id === pickEx)) pickEx = exs[0]?.id;
  let x = `<header class="top"><div><div class="date">Cycle ${cyc.round}, week ${cyc.week}</div><h1>Progress</h1></div><a class="orb glass" href="#history" aria-label="Workout history">${I.cal}</a></header>
    <div class="tiles"><div class="tile"><div class="v plate"><span data-count="${L.weekCount(date)}">${L.weekCount(date)}</span><span class="dim">/${L.plannedLiftsPerWeek()}</span></div><div class="k">lifts this week</div></div><div class="tile"><div class="v plate" data-count="${L.streak(date)}">${L.streak(date)}</div><div class="k">week streak</div></div><div class="tile"><div class="v plate" data-count="${L.lifts().length}">${L.lifts().length}</div><div class="k">total lifts</div></div></div>`;
  x += `<div class="sec">Strength</div><div class="pad">`;
  if (!exs.length) x += `<p class="empty">Log a lift with weights and your estimated max shows up here.</p>`;
  else {
    const hist = L.exerciseHistory(pickEx).slice(-16), last = hist[hist.length - 1], first = hist[0];
    const pickName = exs.find((e) => e.id === pickEx)?.name || "";
    x += `<div class="hscroll" style="margin:0 -18px;padding:0 18px 2px">${exs.map((e) => `<button class="chip" data-act="pick-ex" data-v="${esc(e.id)}" title="${esc(e.name)}" aria-pressed="${e.id === pickEx}">${esc(e.name)}</button>`).join("")}</div>
      <div class="row" style="margin-top:16px;align-items:flex-end"><div class="grow"><div class="xs fog">${pickName.length > 26 ? `${esc(pickName)}, estimated one-rep max` : "Estimated one-rep max"}</div><div class="plate" style="font-size:44px;line-height:1.05"><span data-count="${last.e1rm}">${last.e1rm}</span><span class="fog" style="font-size:18px"> lb</span></div></div>${hist.length > 1 ? `<span class="chip" style="min-height:34px;display:inline-flex;align-items:center;${last.e1rm >= first.e1rm ? "color:var(--fresh)" : ""}">${last.e1rm >= first.e1rm ? "+" : ""}${last.e1rm - first.e1rm} lb</span>` : ""}</div>
      <div class="fig" id="figEx"></div>
      <table class="mini" style="margin-top:8px">${hist.slice(-5).reverse().map((q) => `<tr><td>${esc(fmt(q.date, { month: "short", day: "numeric" }))}</td><td class="fog">${q.sets.map((s) => `${s.w}×${s.r}`).join(", ")}</td><td>${q.e1rm}</td></tr>`).join("")}</table>`;
  }
  x += `</div>`;
  const W = [...(get().weights || [])].sort((a, b) => (a.date < b.date ? -1 : 1)), lw = W[W.length - 1];
  x += `<div class="sec">Bodyweight<button data-act="weigh">Log weight</button></div><div class="pad">${W.length ? `<div class="row" style="align-items:flex-end"><div class="grow"><div class="xs fog">Latest, ${esc(fmt(lw.date, { month: "short", day: "numeric" }))}</div><div class="plate" style="font-size:40px;line-height:1.05">${lw.lb}<span class="fog" style="font-size:18px"> lb</span></div></div>${W.length > 1 ? `<span class="chip" style="min-height:34px;display:inline-flex;align-items:center">${(lw.lb - W[0].lb >= 0 ? "+" : "") + (lw.lb - W[0].lb).toFixed(1)} lb</span>` : ""}</div>${W.length > 1 ? `<div class="fig" id="figW" style="height:150px"></div>` : ""}` : `<p class="empty" style="padding:8px 0">Weigh in once or twice a week at the same time of day, and Atlas will track whether you're gaining at a lean pace.</p>`}</div>`;
  x += `<div class="sec">Progress photos</div><div class="photos" id="photos"><label><input type="file" accept="image/*" data-act="photo-add" hidden>Add a photo</label></div><p class="xs dim" style="margin:8px 6px 0">Photos stay on this phone. They're never uploaded or synced.</p>`;
  x += `<div class="sec">This week<button data-act="recap">Share</button></div>${recapCard(rc)}`;
  const ck = get().checkins.slice(-20);
  x += `<div class="sec">Soreness</div><div class="pad">${ck.length ? `<div class="fig" id="figSore" style="height:140px"></div>` : `<p class="empty" style="padding:8px 0">Your 0 to 10 check-ins show up here.</p>`}</div>`;
  const v = L.setsByGroup(7, date), T = plan().rules.weeklySetTarget;
  x += `<div class="sec">Hard sets, last 7 days</div><div class="pad vol">${["legs", "upper", "core"].map((g) => { const [lo, hi] = T[g], top = hi * 1.4; return `<div><div class="row"><span class="grow">${g[0].toUpperCase() + g.slice(1)}</span><span class="num">${v[g]} <span class="dim sm">of ${lo}-${hi}</span></span></div><div class="track"><div class="zone" style="left:${(lo / top) * 100}%;width:${((hi - lo) / top) * 100}%"></div><div class="fill" style="width:${Math.min(100, (v[g] / top) * 100)}%"></div></div></div>`; }).join("")}</div>`;
  const start = mondayOf(parse(date)); start.setDate(start.getDate() - 77);
  const liftDays = new Set(L.lifts().map((s) => s.date)), rDays = new Set(Object.entries(get().checks).filter(([, q]) => q.length).map(([k]) => k.split(":")[0]));
  let cols = ""; for (let w = 0; w < 12; w++) { let c = ""; for (let d = 0; d < 7; d++) { const q = new Date(start); q.setDate(q.getDate() + w * 7 + d); const k = iso(q); c += `<i class="${liftDays.has(k) ? "l" : rDays.has(k) ? "r" : ""} ${k > date ? "f" : ""}"></i>`; } cols += `<div class="wk">${c}</div>`; }
  x += `<div class="sec">Last 12 weeks</div><div class="pad"><div class="heat" aria-label="Training calendar">${cols}</div><div class="row xs fog" style="gap:16px;margin-top:12px"><span class="row" style="gap:6px"><i class="pip lift"></i>Lift</span><span class="row" style="gap:6px"><i class="pip" style="background:rgba(245,243,238,.35)"></i>Routine</span></div></div>`;
  return x;
};
after.progress = async () => {
  const fe = $("#figEx"); if (fe && pickEx) lineChart(fe, L.exerciseHistory(pickEx).slice(-16).map((q) => ({ y: q.e1rm, label: fmt(q.date, { month: "numeric", day: "numeric" }) })));
  const fs = $("#figSore"); if (fs) lineChart(fs, get().checkins.slice(-20).map((c) => ({ y: c.level, label: fmt(c.date, { month: "numeric", day: "numeric" }) })), { min: 0, max: 10, color: "var(--steady)" });
  const fw = $("#figW"); if (fw) lineChart(fw, [...get().weights].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-20).map((w) => ({ y: w.lb, label: fmt(w.date, { month: "numeric", day: "numeric" }) })), { color: "var(--fresh)" });
  const box = $("#photos"); if (!box) return;
  const list = await Ph.all();
  box.insertAdjacentHTML("beforeend", list.slice(-8).reverse().map((p) => `<figure data-act="photo" data-id="${p.id}" role="button" tabindex="0"><img src="${Ph.url(p)}" alt="Progress photo from ${esc(fmt(p.date, { month: "short", day: "numeric" }))}"><figcaption>${esc(fmt(p.date, { month: "short", day: "numeric" }))}</figcaption></figure>`).join(""));
};
function recapCard(rc) {
  return `<div class="recap"><div class="xs fog">Week of ${esc(fmt(rc.mon, { month: "long", day: "numeric" }))}</div><div class="rbig plate">${rc.lifts} lift${rc.lifts === 1 ? "" : "s"}</div>
    <div class="grid"><div><b class="plate">${rc.sets}</b><span>sets</span></div><div><b class="plate">${rc.vol >= 1000 ? (rc.vol / 1000).toFixed(1) + "k" : rc.vol}</b><span>lb moved</span></div><div><b class="plate">${rc.prs.length}</b><span>PRs</span></div>
    <div><b class="plate">${rc.sleep ? (rc.sleep / 60).toFixed(1) : "—"}</b><span>avg sleep, h</span></div><div><b class="plate">${rc.ready ? Math.round(rc.ready) : "—"}</b><span>avg recovery</span></div><div><b class="plate">${rc.practices + rc.games}</b><span>other sessions</span></div></div>
    ${rc.prs.length ? `<p class="sm" style="margin-top:16px">${rc.prs.map((p) => `${esc(p.name)} ${p.w}×${p.r}`).join(", ")}</p>` : ""}</div>`;
}
async function shareRecap() {
  const rc = B.recap(iso());
  try { await document.fonts.load('800 64px "Mona"'); } catch {}
  const c = document.createElement("canvas"); c.width = 1080; c.height = 1350; const g = c.getContext("2d");
  g.fillStyle = "#0b1020"; g.fillRect(0, 0, 1080, 1350);
  [["#1fbf9a", 200, 180, 700], ["#2a3f9c", 950, 600, 800], ["#3a2a6e", 300, 1250, 700]].forEach(([col, x, y, r]) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col + "aa"); gr.addColorStop(1, col + "00"); g.fillStyle = gr; g.fillRect(0, 0, 1080, 1350); });
  g.fillStyle = "rgba(255,255,255,.08)"; g.beginPath(); g.roundRect?.(60, 60, 960, 1230, 60); g.fill(); g.strokeStyle = "rgba(255,255,255,.18)"; g.lineWidth = 2; g.stroke();
  const F = (w, s) => `${w} ${s}px Mona`;
  g.fillStyle = "#9aa3b5"; g.font = F(500, 38); g.fillText(`Week of ${fmt(rc.mon, { month: "long", day: "numeric" })}`, 130, 190);
  g.fillStyle = "#f5f3ee"; g.font = F(800, 170); g.fillText(`${rc.lifts} lifts`, 120, 380);
  const stats = [[rc.sets, "sets"], [rc.vol >= 1000 ? (rc.vol / 1000).toFixed(1) + "k" : rc.vol, "lb moved"], [rc.prs.length, "PRs"], [rc.sleep ? (rc.sleep / 60).toFixed(1) : "—", "avg sleep"], [rc.ready ? Math.round(rc.ready) : "—", "recovery"], [rc.streak, "week streak"]];
  stats.forEach(([v, k], i) => { const x = 130 + (i % 3) * 290, y = 590 + Math.floor(i / 3) * 220; g.fillStyle = "#f5f3ee"; g.font = F(800, 96); g.fillText(String(v), x, y); g.fillStyle = "#9aa3b5"; g.font = F(500, 32); g.fillText(k, x, y + 50); });
  g.fillStyle = "#f2b544"; g.font = F(650, 38); rc.prs.slice(0, 3).forEach((p, i) => g.fillText(`New best  ${p.name} ${p.w}×${p.r}`, 130, 1060 + i * 56));
  g.fillStyle = "#8a93a6"; g.font = F(650, 30); g.fillText("Rep", 130, 1240);
  const blob = await new Promise((r) => c.toBlob(r, "image/png")), file = new File([blob], `rep-week-${rc.mon}.png`, { type: "image/png" });
  try { if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] }); } catch (e) { if (e.name === "AbortError") return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
}

// ── HISTORY ──────────────────────────────────────────
VIEWS.history = () => {
  const list = [...get().sessions].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.startedAt - a.startedAt));
  let x = `<header class="top"><button class="orb glass" data-act="back" aria-label="Back">${I.back}</button></header><div class="date" style="margin-left:4px">${list.length} workouts</div><h1 style="margin:0 4px 6px">History</h1>`;
  if (!list.length) return x + `<p class="empty">Finished workouts land here.</p>`;
  const groups = {}; for (const s of list) (groups[iso(mondayOf(parse(s.date)))] ||= []).push(s);
  for (const [wk, l] of Object.entries(groups)) x += `<div class="sec">Week of ${esc(fmt(wk, { month: "short", day: "numeric" }))}</div><div class="list">${l.map((s) => { const n = s.ex.reduce((t, e) => t + e.sets.filter((q) => q.done).length, 0); return `<button class="r" data-act="hist" data-id="${s.id}"><span class="grow"><span class="t">${esc(s.title)}</span><br><span class="s">${esc(fmt(s.date, { weekday: "short", month: "short", day: "numeric" }))}, ${n} sets${s.endedAt && s.endedAt - s.startedAt > 6e4 ? `, ${Math.round((s.endedAt - s.startedAt) / 60000)} min` : ""}</span></span><span class="chev">${I.chev}</span></button>`; }).join("")}</div>`;
  return x;
};
function histSheet(id) {
  const s = get().sessions.find((q) => q.id === id); if (!s) return;
  sheet(`<div class="date">${esc(fmt(s.date))}</div><h2 style="margin-bottom:12px">${esc(s.title)}</h2><div class="list">${s.ex.filter((e) => e.sets.some((q) => q.done)).map((e) => `<div class="fld" style="display:block"><b style="font-weight:600">${esc(e.name)}</b><div class="sm fog num">${e.sets.filter((q) => q.done).map((q) => (e.log ? `${q.w || "BW"}×${q.r}` : "done")).join(", ")}</div></div>`).join("")}</div>
    ${s.notes ? `<p class="fog" style="margin-top:12px">${esc(s.notes)}</p>` : ""}<div class="stack"><button class="btn block" data-act="close">Close</button><button class="btn danger block" data-act="hist-del" data-id="${s.id}">Delete workout</button></div>`);
}

// ── ATLAS (coach) ────────────────────────────────────
// ── ATLAS ────────────────────────────────────────────
// Chat runs through your database: the app posts, a worker on your PC answers with the Claude app on your plan.
// While the PC is off, Atlas gives a quick answer from your data and the full reply comes when it's back.
// what to ask depends on where your day is
function suggestions() {
  const date = iso(), day = L.dayPlan(date), S = day.lift ? plan().sessions[day.lift] : null, lifted = get().sessions.some((q) => q.date === date && q.kind === "lift");
  const ck = get().checkins.filter((c) => c.date === date).pop(), tmr = eventsOn(iso(new Date(Date.now() + 864e5))).some((e) => e.kind === "game"), h = new Date().getHours();
  const out = [];
  if (lifted) out.push("How did today's workout go?");
  else if (S?.kind === "lift") out.push(`What should I focus on in ${S.title}?`, "I'm short on time today");
  if (ck?.level >= 5) out.push("I'm sore, adjust today for me");
  else out.push("Something feels tight");
  if (tmr) out.push("Game tomorrow. What should I do tonight?");
  if (h >= 19) out.push("How was my week?"); else out.push("Should I train hard today?");
  out.push("Log a set for me", "Why these weights?", "What do you remember about me?");
  return [...new Set(out)].slice(0, 6);
}
const atlas = { seen: null, pending: [], poll: null, more: false, sending: false };
const workerOnline = () => !!atlas.seen && Date.now() - new Date(atlas.seen).getTime() < 90e3;
// newest note Atlas (or Claude) left for a screen. Notes about the day itself (today's read, lift cues, cards) only count
// on the day they were written, so yesterday's "push the incline" never shows up this morning; the rest last a day and a half.
const DAILY_NOTES = new Set(["today", "lift", "cards"]);
function atlasNote(topic) {
  const n = (get().notes || []).filter((q) => q.topic === topic).sort((a, b) => (a.at < b.at ? 1 : -1))[0];
  if (!n) return null;
  return DAILY_NOTES.has(topic) ? (iso(new Date(n.at)) === iso() ? n : null) : Date.now() - new Date(n.at).getTime() < 36 * 3600e3 ? n : null;
}
// Atlas's debrief of a finished workout: { id, title, date, text }, written on your PC a minute or two after it syncs
function atlasDebrief(date = iso()) {
  for (const n of (get().notes || []).filter((q) => q.topic === "debrief").sort((a, b) => (a.at < b.at ? 1 : -1))) {
    try { const j = JSON.parse(n.body); if (j?.date === date && j.text) return { ...j, at: n.at }; } catch {}
  }
  return null;
}
// what Atlas says about today, for the Today pill and the top of the Atlas tab. Once today's lift is logged the morning
// note is out of date: the debrief takes its place, or the app's own line until the debrief arrives.
function todayRead(r) {
  const d = iso(), lift = get().sessions.filter((q) => q.date === d && q.kind === "lift").sort((a, b) => (b.endedAt || 0) - (a.endedAt || 0))[0];
  const db = lift ? atlasDebrief(d) : null;
  if (db) return { k: `After ${db.title || "your workout"}`, text: db.text, at: db.at };
  const n = atlasNote("today");
  if (n && !(lift?.endedAt && new Date(n.at).getTime() < lift.endedAt)) return { k: "Today's read", text: n.body, at: n.at };
  return { k: "Today's read", text: atlasLine(r), at: null };
}
// Atlas on Health and Progress: one sentence, like Today's pill, so the rings and numbers lead. The full note is on the Atlas tab.
const atlasStrip = (topic) => { const n = atlasNote(topic); if (!n) return ""; const [lead, rest] = leadSplit(n.body); return `<a class="coachline small" href="#coach" aria-label="Atlas: ${esc(lead)}${rest ? ". Full note on the Atlas tab" : ""}"><span class="breath" aria-hidden="true"></span><p><b>Atlas</b> ${esc(lead)}</p>${rest ? `<span class="chev" aria-hidden="true">${I.chev}</span>` : ""}</a>`; };
// Atlas replies: the short answer reads like a text; anything with "## " sections becomes cards.
// Inside a card, "- Label: value" lines become stat rows, and weights, reps and times are set in plate numbers.
const numHi = (h) => h.replace(/(\d+(?:\.\d+)?\s?[×x]\s?\d+(?:,\s?\d+)*)|(\d+(?:\.\d+)?)\s?(lb|reps?|ms|bpm|min|h)\b/g, (m) => `<span class="pn">${m}</span>`);
const inl = (t) => numHi(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
function linesHTML(p) {
  // runs of "- " lines become a list (or stat rows when every line is "Label: value"); other lines are paragraphs
  const out = [], bullet = (l) => /^\s*[-•] /.test(l); let run = [];
  const flush = () => {
    if (!run.length) return; const items = run.map((l) => l.replace(/^\s*[-•] /, "")); run = [];
    if (items.every((l) => /^[^:]{1,32}:\s/.test(l.replace(/\*\*/g, "")))) out.push(`<dl class="stats">${items.map((l) => { const c = l.replace(/\*\*/g, ""), k = c.indexOf(":"); return `<div><dt>${inl(c.slice(0, k))}</dt><dd>${inl(c.slice(k + 1).trim())}</dd></div>`; }).join("")}</dl>`);
    else out.push(`<ul>${items.map((l) => `<li>${inl(l)}</li>`).join("")}</ul>`);
  };
  for (const l of p.split("\n").filter((x) => x.trim())) { if (bullet(l)) run.push(l); else { flush(); out.push(`<p>${inl(l)}</p>`); } }
  flush(); return out.join("");
}
const fmtMsg = (t) => {
  const parts = esc(t).split(/^#{2,3}\s+/m), lead = parts.shift();
  const body = lead.split(/\n{2,}/).filter((p) => p.trim()).map(linesHTML).join("");
  const cards = parts.map((sec) => { const nl = sec.indexOf("\n"), title = nl < 0 ? sec : sec.slice(0, nl), rest = nl < 0 ? "" : sec.slice(nl + 1); return `<div class="acard"><b class="ah">${inl(title.trim())}</b>${rest.split(/\n{2,}/).filter((p) => p.trim()).map(linesHTML).join("")}</div>`; }).join("");
  return body + (cards ? `<div class="acards">${cards}</div>` : "");
};
function actionHTML(m, a, i) {
  const k = `${m.id}:${i}`, done = (get().atlasApplied || {})[k];
  const what = a.type === "tweak" ? (a.changes || []).map((c) => c.drop ? `Skip ${c.ex}` : c.swap ? `${c.ex} → ${c.swap}` : `${c.ex}: ${[c.sets ? `${c.sets} sets` : "", c.weight ? `${c.weight} lb` : ""].filter(Boolean).join(", ")}`).join("<br>")
    : a.type === "log" ? (a.entries || []).map((e) => `${esc(e.ex)}: ${(e.sets || []).map((q) => `${q.w ? `${q.w}×` : ""}${q.r}`).join(", ")}`).join("<br>") : "";
  return `<div class="act glass"><div class="grow"><b>${esc(a.label || (a.type === "log" ? "Log these sets" : "Change today's workout"))}</b><p>${what}</p></div><button class="btn ${done ? "ghost" : "chalk"} sm" data-act="atlas-apply" data-m="${m.id}" data-i="${i}" ${done ? "disabled" : ""}>${done ? "Done" : "Apply"}</button></div>`;
}
const dayLabel = (t) => { const d = iso(new Date(t)); return d === iso() ? "Today" : d === iso(new Date(Date.now() - 864e5)) ? "Yesterday" : fmt(d, { weekday: "long", month: "short", day: "numeric" }); };
const timeLabel = (t) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
function threadMsgs() { const cut = get().atlasCleared || 0; return (get().atlas || []).filter((m) => typeof m.id !== "number" || m.id > cut); }
function threadHTML() {
  const msgs = threadMsgs();
  if (!msgs.length) return `<div class="atempty"><p>Ask me anything about your training. I can see your plan, your lifts, check-ins and Watch data, I remember what you tell me, and I can change today's workout or log sets when you ask.</p>
    <div class="askgrid">${suggestions().slice(0, 4).map((q) => `<button class="glass" data-act="atlas-suggest" data-v="${esc(q)}">${esc(q)}</button>`).join("")}</div></div>`;
  const last = msgs[msgs.length - 1], waiting = last.role === "user" && last.status !== "error";
  let out = "", lastDay = "";
  for (const m of msgs) {
    const at = m.created_at || Date.now(), dl = dayLabel(at);
    if (dl !== lastDay) { out += `<div class="daysep"><span>${esc(dl)}</span></div>`; lastDay = dl; }
    out += m.role === "user"
      ? `<div class="msg me ${m.status === "error" ? "err" : ""}"><p>${esc(m.body)}</p>${m.status === "error" ? `<span class="mt">Didn't go through. <button class="link inline" data-act="atlas-suggest" data-v="${esc(m.body)}">Try again</button></span>` : ""}</div>`
      : `<div class="msg at"><span class="av" aria-hidden="true"></span><div class="mb">${fmtMsg(m.body)}${(m.actions || []).map((a, i) => actionHTML(m, a, i)).join("")}<span class="mt">${timeLabel(at)}</span></div></div>`;
  }
  if (waiting) out += `<div class="msg at typing"><span class="av" aria-hidden="true"></span><div class="mb">${workerOnline() ? `<i class="dots"><b></b><b></b><b></b></i>` : `<p class="fog">Saved. I'll answer in full as soon as your PC is on.</p>`}</div></div>`;
  return out;
}
function atlasStatus() {
  if (!Sync.enabled()) return `<span class="st"><i class="dot"></i>Turn on cloud sync to chat</span>`;
  return workerOnline() ? `<span class="st"><i class="dot fresh"></i>Online on your PC</span>` : `<span class="st"><i class="dot steady"></i>Your PC is off. Quick answers now, full replies later</span>`;
}
// What the scores say over time, as cards that lead with one number. Only ones with something real to say show up.
function scoreInsights(date = iso()) {
  const out = [], ps = L.predictionStats(date);
  if (ps.ready) out.push({ tone: ps.recent >= ps.earlier ? "good" : "watch", stat: `${ps.within1}`, unit: "%", t: "Rep predictions", d: `Within one rep on ${ps.within1}% of ${ps.n} sets${ps.recent > ps.earlier ? `, up from ${ps.earlier}% to ${ps.recent}% as it learns your lifts` : ""}. It corrects itself for each lift as you log.` });
  const add = (d) => { const x = []; for (let i = 0; i < d; i++) x.push(addDays(date, -i)); return x; };
  const avgOf = (a) => (a.length ? a.reduce((t, v) => t + v, 0) / a.length : null);
  const ss = (d) => B.sleepScore(d)?.score, H = (d) => B.healthOn(d) || {};
  const w1 = add(7).map(ss).filter((v) => v != null), w2 = add(14).slice(7).map(ss).filter((v) => v != null);
  if (w1.length >= 4 && w2.length >= 4) { const a = avgOf(w1), b = avgOf(w2), d = Math.round(a - b); if (Math.abs(d) >= 4) out.push({ tone: d > 0 ? "good" : "watch", stat: `${d > 0 ? "+" : ""}${d}`, unit: "pts", t: `Sleep is trending ${d > 0 ? "up" : "down"}`, d: `7-night average ${Math.round(a)}, ${d > 0 ? "up" : "down"} from ${Math.round(b)}.` }); }
  const noon = (ms) => { const t = new Date(ms); return (t.getHours() * 60 + t.getMinutes() - 720 + 1440) % 1440; };
  const on1 = add(7).map((d) => H(d).sl?.on).filter(Boolean).map(noon), on2 = add(21).slice(7).map((d) => H(d).sl?.on).filter(Boolean).map(noon);
  if (on1.length >= 4 && on2.length >= 5) { const d = Math.round(avgOf(on1) - avgOf(on2)); if (Math.abs(d) >= 20) out.push({ tone: d > 0 ? "watch" : "good", stat: `${d > 0 ? "+" : "−"}${Math.abs(d)}`, unit: "min", t: d > 0 ? "Bedtime is sliding later" : "Falling asleep earlier", d: d > 0 ? "Late nights cost bedtime points and next-day recovery." : "Earlier nights are lifting your bedtime score." }); }
  const deep = add(7).map((d) => H(d).sl).filter((x) => x?.asleep).map((x) => (x.deep / x.asleep) * 100);
  if (deep.length >= 4) { const a = Math.round(avgOf(deep)); if (a < 12) out.push({ tone: "watch", stat: `${a}%`, unit: "deep", t: "Deep sleep is light", d: "Cooler room, no caffeine after 2pm, last meal 3 hours before bed." }); else if (a >= 18) out.push({ tone: "good", stat: `${a}%`, unit: "deep", t: "Deep sleep looks strong", d: "That's when most muscle repair happens. Keep the routine." }); }
  const hv = add(7).map((d) => H(d).hrv).filter(Boolean), base = B.baseline("hrv", addDays(date, -7));
  if (hv.length >= 4 && base) { const pct = Math.round(((avgOf(hv) - base) / base) * 100); if (Math.abs(pct) >= 7) out.push({ tone: pct > 0 ? "good" : "watch", stat: `${pct > 0 ? "+" : ""}${pct}%`, unit: "HRV", t: pct > 0 ? "HRV is climbing" : "HRV is dipping", d: pct > 0 ? "Your body is handling the training well. Good week to push." : "Stress is stacking up. Protect sleep before adding load." }); }
  let over = 0, under = 0, n = 0;
  for (const d of add(7).slice(1)) { const r = B.readiness(d); if (!r) continue; const st = B.strain(d); n++; if (st.where === "over") over++; if (st.where === "under" && r.key === "ready") under++; }
  if (n >= 4 && over >= 3) out.push({ tone: "warn", stat: `${over}/${n}`, unit: "days", t: "Over your strain range", d: "More than recovery can cover. Take one easier day this week." });
  else if (n >= 4 && under >= 3) out.push({ tone: "good", stat: `${under}/${n}`, unit: "days", t: "Room to push", d: "You were recovered but under your strain range. Add a set or a session." });
  const top = L.loggedExercises().map(({ id, name }) => ({ name, h: L.exerciseHistory(id) })).filter((x) => x.h.length >= 2).sort((a, b) => b.h.length - a.h.length)[0];
  if (top) { const old = top.h.find((x) => daysBetweenIso(x.date, date) <= 35) || top.h[0], now = top.h[top.h.length - 1], d = Math.round(now.e1rm - old.e1rm); if (d > 0 && old !== now) out.push({ tone: "good", stat: `+${d}`, unit: "lb", t: `${top.name} est. max`, d: `Up ${Math.round((d / old.e1rm) * 100)}% since ${parse(old.date).toLocaleDateString([], { month: "short", day: "numeric" })}. The plan is working.` }); }
  const tm = B.tomorrow(date); if (tm && tm.best.score - tm.usual.score >= 4) out.push({ tone: "info", stat: `${tm.best.score}`, unit: "tomorrow", t: `Sleep ${B.hm(tm.targetMin)} tonight`, d: `Recovery tomorrow: ${tm.best.score} instead of ${tm.usual.score} on your usual sleep.` });
  return out;
}
const daysBetweenIso = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
const addDays = (d, n) => { const x = parse(d); x.setDate(x.getDate() + n); return iso(x); };
// Atlas's cards from your PC: a JSON list of { stat, unit, t, d, tone }
function atlasCards() { const n = atlasNote("cards"); if (!n) return []; try { const a = JSON.parse(n.body); return Array.isArray(a) ? a.filter((c) => c && c.t).slice(0, 4) : []; } catch { return []; } }
// ── What Atlas remembers ──
// The notebook on your PC comes over as a "memory" note (js/sync.js keeps the newest). You can see what Atlas believes
// about you, how sure it is and why, and forget anything that's wrong. Forgetting and "tell Atlas" go to your PC as chat
// messages with a command, so they work the same way whether the PC is on now or later.
const CONF = { told: [3, "You told me"], high: [3, "Sure of this"], medium: [2, "Fairly sure"], low: [1, "A hunch so far"] };
function memory() {
  const D = get(), m = D.atlasMemory || {}, gone = new Set(D.atlasForgot || []);
  const facts = (m.facts || []).filter((f) => f?.t && !gone.has(f.id));
  // things you just told Atlas show right away, until the PC has added them to its notes
  const told = (D.atlasTold || []).filter((x) => Date.now() - x.at < 3 * 864e5 && !facts.some((f) => f.t === x.t)).map((x) => ({ t: x.t, conf: "told", pending: true }));
  const order = { told: 0, high: 1, medium: 2, low: 3 };
  return { has: !!D.atlasMemory, facts: [...told, ...facts.sort((a, b) => (order[a.conf] ?? 4) - (order[b.conf] ?? 4))], follow: (m.follow || []).filter((f) => f.due >= addDays(iso(), -2)), graded: m.graded || [], bets: m.bets || [], chats: m.chats || [] };
}
const pips = (n) => `<span class="pips" aria-hidden="true">${[1, 2, 3].map((i) => `<i class="${i <= n ? "on" : ""}"></i>`).join("")}</span>`;
const shortDay = (d) => fmt(d, { month: "short", day: "numeric" });
function factSub(f) {
  if (f.pending) return "Saving to Atlas's notes";
  const [, sure] = CONF[f.conf] || CONF.low;
  return f.conf === "told" ? sure : `${sure}${f.since ? `, since ${shortDay(f.since)}` : ""}`;
}
const factRow = (f, i) => `<button class="mfact ${f.conf === "told" ? "told" : ""}" data-act="atlas-fact" data-v="${i}" aria-label="${esc(`${f.t}. ${factSub(f)}`)}">${pips((CONF[f.conf] || CONF.low)[0])}<span class="grow"><span class="t">${esc(f.t)}</span><span class="s">${esc(factSub(f))}</span></span><span class="chev" aria-hidden="true">${I.chev}</span></button>`;
function memoryHTML() {
  const M = memory(), right = M.graded.filter((g) => g.hit).length, fu = M.follow[0];
  atlas.facts = M.facts;
  const head = `<div class="sec"><span>What I remember${M.facts.length ? ` <span class="cnt">${M.facts.length}</span>` : ""}</span><button data-act="atlas-tell">Tell me something</button></div>`;
  if (!M.facts.length) return `${head}<div class="mem glass"><p class="memempty">I'm still getting to know you. As you train I'll keep what I learn here, so you can see it and correct me. Tell me anything I should keep in mind, like an injury, a goal or a busy week.</p></div>`;
  const lines = [
    fu ? `<p class="mline"><b>${esc(fu.due <= iso() ? "I'll ask today" : `I'll ask ${fmt(fu.due, { weekday: "long" })}`)}</b> ${esc(fu.t)}</p>` : "",
    M.graded.length >= 2 ? `<p class="mline"><b>My calls</b> <span class="plate">${right}</span> of <span class="plate">${M.graded.length}</span> recent predictions came true</p>` : "",
  ].join("");
  const more = M.facts.length > 4 || M.chats.length || M.bets.length;
  return `${head}<div class="mem glass">${M.facts.slice(0, 4).map(factRow).join("")}${lines}${more ? `<button class="mall" data-act="atlas-memory">See everything I remember</button>` : ""}</div>`;
}
function memorySheet() {
  const M = memory(); atlas.facts = M.facts;
  const sec = (t, body) => (body ? `<div class="sec">${t}</div>${body}` : "");
  sheet(`<h2 style="font-size:28px;margin-bottom:4px">What I remember</h2><p class="fog sm">Tap anything that's wrong and I'll forget it.</p>
    ${sec("About you", M.facts.length ? `<div class="mem glass">${M.facts.map(factRow).join("")}</div>` : "")}
    ${sec("I'll check in about", M.follow.length ? `<div class="mem glass">${M.follow.map((f) => `<p class="mline"><b>${esc(fmt(f.due, { weekday: "short", month: "short", day: "numeric" }))}</b> ${esc(f.t)}</p>`).join("")}</div>` : "")}
    ${sec("What I expect this week", M.bets.length ? `<div class="mem glass">${M.bets.map((b) => `<p class="mline">${esc(b.t)}</p>`).join("")}</div>` : "")}
    ${sec("How my calls went", M.graded.length ? `<div class="mem glass">${M.graded.slice().reverse().map((g) => `<p class="mline"><b class="${g.hit ? "hit" : "miss"}">${g.hit ? "Right" : "Wrong"}</b> ${esc(g.t)}${g.result ? `<span class="s">${esc(g.result)}</span>` : ""}</p>`).join("")}</div>` : "")}
    ${sec("We talked about", M.chats.length ? `<div class="mem glass">${M.chats.slice().reverse().map((c) => `<p class="mline"><b>${esc(shortDay(c.date))}</b> ${esc(c.gist)}</p>`).join("")}</div>` : "")}
    <div class="stack" style="margin-top:20px"><button class="btn chalk block" data-act="atlas-tell">Tell me something to remember</button><button class="btn ghost block" data-act="close">Close</button></div>`);
}
function factSheet(i) {
  const f = atlas.facts?.[i]; if (!f) return;
  const told = f.conf === "told";
  sheet(`<div class="nk">${told ? "You told me" : "Something I noticed"}</div><h2 style="font-size:26px;margin:2px 0 12px;text-wrap:pretty">${esc(f.t)}</h2>
    ${f.ev ? `<p class="fog" style="line-height:1.45">${esc(f.ev)}</p>` : ""}
    ${told ? "" : `<p class="memsure">${pips((CONF[f.conf] || CONF.low)[0])}${esc(factSub(f))}</p>`}
    <p class="fog sm" style="margin-top:14px">${told ? "I take this into account in every answer and every workout I shape." : "I'll keep checking this against your workouts and drop it if it stops holding."} If it's wrong, I'll forget it.</p>
    <div class="stack" style="margin-top:18px"><button class="btn chalk block" data-act="atlas-forget" data-v="${i}">Forget this</button><button class="btn ghost block" data-act="close">Keep it</button></div>`);
}
function tellSheet() {
  sheet(`<h2 style="font-size:28px">Tell Atlas something to remember</h2><p class="fog sm" style="margin:6px 0 14px">Like an injury, a goal or a change in your schedule. It shapes my advice from now on, and you can remove it any time.</p>
    <textarea id="memIn" rows="3" maxlength="200" placeholder="Games are on Saturdays, so keep Fridays light"></textarea>
    <div class="stack" style="margin-top:16px"><button class="btn chalk block" data-act="atlas-tell-save">Remember this</button><button class="btn ghost block" data-act="close">Cancel</button></div>`);
  setTimeout(() => $("#memIn")?.focus(), 250);
}
// first sentence big, the rest quiet: never a wall of text
function leadSplit(t) { const m = String(t).match(/^(.+?[.!?])\s+(.+)$/s); return m ? [m[1], m[2]] : [String(t), ""]; }
VIEWS.coach = () => {
  const r = B.readiness(), ins = L.insights(iso());
  const wk = (get().notes || []).filter((n) => n.topic === "week" && Date.now() - new Date(n.at).getTime() < 7 * 864e5).sort((a, b) => (a.at < b.at ? 1 : -1))[0];
  const topical = ["body", "progress"].map(atlasNote).filter(Boolean), seen = new Set();
  // cards you swipe through: the weekly check-in, Atlas's notes, then what the app spotted in your data
  const cards = [
    ...(wk ? [{ tone: "fresh", t: "Your week", d: wk.body, k: "week" }] : []),
    ...atlasCards(),
    ...(() => { try { return Learn.learnedCards(); } catch { return []; } })(),
    ...scoreInsights(),
    ...topical.map((n) => ({ tone: "fresh", t: n.topic === "body" ? "Recovery" : "Progress", d: n.body })),
    ...ins.map((n) => ({ tone: n.tone, t: n.t, d: n.d })),
  ].filter((c) => { const k = String(c.t).toLowerCase().replace(/[^a-z]/g, ""); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 6);
  const tr = todayRead(r), [lead, restTxt] = leadSplit(tr.text), S = scoresNow();
  const preview = (d) => String(d || "").replace(/\*\*/g, "").replace(/^\s*[-•]\s+/gm, "").replace(/\s*\n+\s*/g, " ");
  atlas.cards = cards;
  const thinking = threadMsgs().slice(-1)[0]?.role === "user";
  return `<header class="athead"><span class="orbig ${thinking && workerOnline() ? "thinking" : ""}" aria-hidden="true">${BAR}</span><div class="grow"><h1>Atlas</h1><div class="atstat" id="atStat">${atlasStatus()}</div></div>${threadMsgs().length ? `<button class="orb glass" data-act="atlas-new" aria-label="New chat"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>` : ""}</header>
    <section class="brief"><div class="nk">${esc(tr.k)}${tr.at ? `<span class="when">${timeLabel(tr.at)}</span>` : ""}</div>${restTxt ? `<details class="leadmore"><summary><p class="lead">${esc(lead)}</p><span class="more2">More</span></summary><p class="rest">${esc(restTxt)}</p></details>` : `<p class="lead">${esc(lead)}</p>`}
      <div class="bscores">${[["sleep", "Sleep", S.sleep?.score, SC.sleep], ["recovery", "Recovery", S.rec?.score, recCol(S.rec)], ["strain", "Strain", S.strain.pct, SC.strain], ["energy", "Energy", S.energy.now, SC.energy]].map(([k, n, v, c]) => `<a href="#score/${k}" style="--rc:${c}"><i></i>${n}<b class="plate">${v ?? "–"}</b></a>`).join("")}</div></section>
    ${cards.length ? `<div class="sec"><span>Noticing <span class="cnt">${cards.length}</span></span></div><div class="cards hscroll">${cards.map((c, k) => `<button class="icard glass ${c.tone || ""} ${c.stat ? "hasstat" : ""}" data-act="atlas-card" data-v="${k}">${c.stat ? `<span class="istat plate">${esc(c.stat)}${c.unit ? `<small>${esc(c.unit)}</small>` : ""}</span>` : `<i class="tn" aria-hidden="true"></i>`}<b>${esc(c.t)}</b><p>${esc(preview(c.d))}</p></button>`).join("")}</div>` : ""}
    ${memoryHTML()}
    <div class="thread" id="thread">${threadHTML()}</div>
    <div class="hscroll suggest">${suggestions().map((q) => `<button class="chip" data-act="atlas-suggest" data-v="${esc(q)}">${esc(q)}</button>`).join("")}</div>
    <button class="link" data-act="ask">Open in the Claude app instead</button>`;
};
after.coach = () => {
  const D = get(), ids = (D.notes || []).map((n) => n.id).filter((id) => !(D.seenNotes || []).includes(id)); if (ids.length) { D.seenNotes = [...(D.seenNotes || []), ...ids].slice(-50); save(true); ids.forEach((id) => Sync.noteSeen(id)); }
  atlasFetch(); atlasPoll(); requestAnimationFrame(() => { const t = $("#thread"); if (t && (get().atlas || []).length) t.lastElementChild?.scrollIntoView({ block: "end" }); }); };
async function atlasFetch() {
  if (!Sync.enabled()) return;
  try {
    const r = await Sync.atlasThread(0);
    atlas.seen = r.worker_seen; atlas.pending = r.pending || [];
    const before = JSON.stringify(get().atlas || []);
    get().atlas = (r.msgs || []).slice(-60); if (JSON.stringify(get().atlas) !== before) save(true);
    if (view === "coach") { const t = $("#thread"), st = $("#atStat"); if (t && JSON.stringify(get().atlas) !== before) { t.innerHTML = threadHTML(); t.lastElementChild?.scrollIntoView({ block: "end", behavior: calm() ? "auto" : "smooth" }); } if (st) st.innerHTML = atlasStatus(); $(".orbig")?.classList.toggle("thinking", threadMsgs().slice(-1)[0]?.role === "user" && workerOnline()); }
  } catch {}
}
function atlasPoll() {
  clearTimeout(atlas.poll); if (view !== "coach" || !Sync.enabled()) return;
  atlas.poll = setTimeout(async () => { await atlasFetch(); atlasPoll(); }, atlas.pending.length ? 2000 : 12000);
}
// quick answers from your own data while the PC is off (the full reply still comes later)
function quickAnswer(q) {
  const t = q.toLowerCase(), r = B.readiness(), date = iso(), day = L.dayPlan(date), S = day.lift ? plan().sessions[day.lift] : null;
  if (/sore|tight|hurt|pain|pinch|ache/.test(t)) return "Quick answer: if it's a sharp or pinching pain, skip that exercise today and tell me which one. If it's normal soreness, check in on Today and I'll trim sets on the sore muscles. Hip or quad trouble: keep the PT work, drop anything that pinches.";
  if (/short|time|quick|busy|rushed/.test(t)) return "Quick answer: tap Short on time on Today. It keeps the main lifts and drops the extras, about 20 to 25 minutes. Something is always better than nothing.";
  if (/weight|how much|why.*(these|this)|heav/.test(t) && S?.kind === "lift") { const w = L.buildWorkout(day.lift, { date, ready: r?.score }); return "Quick answer: today's weights come from your last session.\n\n" + w.ex.filter((e) => e.target).slice(0, 4).map((e) => `- ${e.name}: ${e.target} lb. ${e.why || ""}`).join("\n"); }
  if (/train|lift|today|ready|hard|push|rest/.test(t)) return r ? `Quick answer: recovery is ${r.score}, ${r.t.toLowerCase()}. ${r.score >= 70 ? "Train as planned and push the top of your rep ranges." : r.score >= 50 ? "Train, but leave an extra rep in the tank on every set." : "Go light today or do the recovery routine. Sleep is the fix."}` : "Quick answer: check in on Today first so I can see your sleep and soreness, then I'll tell you how hard to go.";
  if (/sleep/.test(t)) return `Quick answer: aim for ${plan().rules.sleepTarget || 8.5} hours. Your readiness and your lifts follow your sleep more than anything else.`;
  return null;
}
// Errors say what failed and what to do next, never the raw technical message.
function errHint(e) {
  const m = String(e?.message || "");
  if (!navigator.onLine || e instanceof TypeError || /fetch|network|load failed|offline|timed? ?out/i.test(m)) return "Check your connection and try again.";
  if (/Server said (401|403)|sync key|invalid key/i.test(m)) return "Your sync key may be wrong. Check it in Settings.";
  if (/Server said 5\d\d/.test(m)) return "The database is having trouble. Try again in a minute.";
  return "Try again in a moment.";
}
async function atlasSendMsg(text, extra = null) {
  text = (text || "").trim(); if (!text || atlas.sending) return;
  if (!Sync.enabled()) return toast("Turn on cloud sync in Settings to chat with Atlas");
  atlas.sending = true;
  const D = get(); D.atlas = [...(D.atlas || []), { id: `tmp${Date.now()}`, role: "user", body: text, status: "pending" }];
  const t = $("#thread"); if (t) { t.innerHTML = threadHTML(); t.lastElementChild?.scrollIntoView({ block: "end", behavior: "smooth" }); }
  $(".orbig")?.classList.toggle("thinking", workerOnline());
  const inp = $("#atlasIn"); if (inp) { inp.value = ""; inp.style.height = ""; }
  try {
    const m = await Sync.atlasSend(text, { date: iso(), view, active: !!D.active, at: new Date().toString(), ...(extra || {}) });
    // a quick answer would be wrong for "forget this" or "remember this": those are for your PC's notebook
    if (!workerOnline() && !extra?.cmd) { const qa = quickAnswer(text); if (qa) await Sync.atlasAnswered(m.id, qa); }
    await atlasFetch(); atlasPoll();
  } catch (e) { toast(`Couldn't send to Atlas. ${errHint(e)}`); D.atlas = D.atlas.filter((q) => !String(q.id).startsWith("tmp")); if (t) t.innerHTML = threadHTML(); const back = $("#atlasIn"); if (back && !back.value) { back.value = text; back.dispatchEvent(new Event("input")); } }
  atlas.sending = false;
}
// apply what Atlas suggested, once you tap Apply
function atlasApply(mid, i) {
  const D = get(), m = (D.atlas || []).find((q) => String(q.id) === String(mid)), a = m?.actions?.[i]; if (!a) return;
  const date = a.date || iso();
  if (a.type === "tweak") {
    D.tweaks = { ...(D.tweaks || {}), [date]: [...((D.tweaks || {})[date] || []), ...(a.changes || [])] };
    if (D.active && date === iso()) for (const c of a.changes || []) {
      const k = D.active.ex.findIndex((e) => e.id === c.ex || e.name.toLowerCase().includes(String(c.ex).toLowerCase())); if (k < 0) continue;
      const e = D.active.ex[k], started = e.sets.some((q) => q.done);
      if (c.drop && !started) { D.active.ex.splice(k, 1); continue; }
      if (c.swap && !started) { const lib = L.findExercise(c.swap); Object.assign(e, { id: lib?.id || e.id, name: lib?.name || c.swap, muscles: lib?.muscles || e.muscles, bar: !!lib?.bar, prev: null, typ: 0 }); e.sets.forEach((q) => { q.w = ""; q.ghost = ""; }); }
      if (c.sets) { const n = Math.max(e.sets.filter((q) => q.done).length, Math.min(8, +c.sets)); e.sets = Array.from({ length: n }, (_, j) => e.sets[j] || { w: e.sets[0]?.w || "", r: "", done: false, ghost: "" }); }
      if (c.weight) { e.target = +c.weight; e.sets.forEach((q) => { if (!q.done) q.w = +c.weight; }); }
    }
    toast(D.active ? "Workout updated" : "Today's workout updated");
  } else if (a.type === "log") {
    const entries = a.entries || [];
    if (D.active) for (const en of entries) {
      const e = D.active.ex.find((x) => x.name.toLowerCase().includes(String(en.ex).toLowerCase())); if (!e) continue;
      for (const q of en.sets || []) { const row = e.sets.find((x) => !x.done) || (e.sets.push({ w: "", r: "", done: false, ghost: "" }), e.sets[e.sets.length - 1]); Object.assign(row, { w: +q.w || 0, r: +q.r || 0, done: true }); }
    }
    else D.sessions.push({ id: uid(), date, key: "atlas", kind: "lift", title: a.title || "Logged with Atlas", startedAt: Date.now(), endedAt: Date.now(), notes: "Logged by talking to Atlas",
      ex: entries.map((en) => { const lib = L.findExercise(en.ex); return { id: lib?.id || String(en.ex).toLowerCase().replace(/[^a-z0-9]+/g, "-"), name: lib?.name || en.ex, muscles: lib?.muscles || [], group: lib ? GROUP_OF(lib.muscles) : "upper", log: true, reps: "", sets: (en.sets || []).map((q) => ({ w: +q.w || 0, r: +q.r || 0, done: true })) }; }) });
    toast("Logged");
  }
  D.atlasApplied = { ...(D.atlasApplied || {}), [`${mid}:${i}`]: true };
  save(); haptic(); const t = $("#thread"); if (t) t.innerHTML = threadHTML();
}
// the chat box lives outside the page so it stays put while pages slide
const dock = document.createElement("div"); dock.id = "dock";
dock.innerHTML = `<div class="composer glass"><textarea id="atlasIn" rows="1" placeholder="Message Atlas" aria-label="Message Atlas" enterkeyhint="send"></textarea><button class="send" data-act="atlas-send" aria-label="Send"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button></div>`;
document.body.append(dock);
dock.addEventListener("click", (ev) => { if (ev.target.closest("[data-act=atlas-send]")) atlasSendMsg($("#atlasIn").value); });
const atlasIn = $("#atlasIn");
atlasIn.addEventListener("input", () => { atlasIn.style.height = "auto"; atlasIn.style.height = Math.min(120, atlasIn.scrollHeight) + "px"; });
atlasIn.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); atlasSendMsg(atlasIn.value); } });
atlasIn.addEventListener("focus", () => document.body.classList.add("typing"));
atlasIn.addEventListener("blur", () => setTimeout(() => document.body.classList.remove("typing"), 120));
async function askClaude(copyOnly) {
  const q = ($("#atlasIn")?.value || "").trim() || "Review my last 4 weeks", prompt = L.claudePrompt(q);
  try { await navigator.clipboard.writeText(prompt); } catch {}
  if (copyOnly) return toast("Copied. Paste it into Claude Duet or Claude.");
  const short = prompt.length < 7000;
  toast(short ? "Opening Claude" : "Copied. Paste it into Claude.");
  const a = document.createElement("a"); a.href = short ? `https://claude.ai/new?q=${encodeURIComponent(prompt)}` : "https://claude.ai/new"; a.target = "_blank"; a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove();
}

// Atlas's notes for Body and Progress sit right under each screen's header
for (const topic of ["body", "progress"]) { const f = VIEWS[topic]; VIEWS[topic] = () => { const h = f(), i = h.indexOf("</header>"), strip = atlasStrip(topic); return i < 0 || !strip ? h : h.slice(0, i + 9) + strip + h.slice(i + 9); }; }

// ── SETTINGS ─────────────────────────────────────────
// settings icons: small tinted tiles, one colour per group, so the page scans in a glance
const IC = {
  plan: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" stroke-width="3"/>',
  cycle: '<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/>',
  bar: '<path d="M6.5 7v10M17.5 7v10M3.5 10v4M20.5 10v4M6.5 12h11"/>',
  plates: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5"/>',
  bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  widgets: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  watch: '<rect x="7" y="6" width="10" height="12" rx="3"/><path d="M9 6l1-3h4l1 3M9 18l1 3h4l1-3"/>',
  phone: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 17.5h2"/>',
  sound: '<path d="M4 10v4h4l5 4V6l-5 4z"/><path d="M16.5 9a4 4 0 0 1 0 6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  cloud: '<path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 9.6 4.2 4.2 0 0 0 7 18z"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>',
  atlas: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.5"/>',
  up: '<path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>',
  down: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
};
const ico = (k, tone) => `<span class="ico ${tone}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${IC[k]}</svg></span>`;
VIEWS.settings = () => {
  const s = get().settings, edited = !!get().planOverride, R = s.reminders || {};
  const remOn = R.on && pushOK() && Notification.permission === "granted";
  const link = (href, k, tone, label, val = "") => `<a class="r" href="${href}">${ico(k, tone)}<span class="grow t">${label}</span>${val ? `<span class="s">${val}</span>` : ""}<span class="chev">${I.chev}</span></a>`;
  const act = (a, k, tone, label, val = "", extra = "") => `<button class="r" data-act="${a}"${extra}>${ico(k, tone)}<span class="grow t">${label}</span>${val ? `<span class="s">${val}</span>` : ""}<span class="chev">${I.chev}</span></button>`;
  const sw = (key, k, tone, label, sub) => `<div class="fld">${ico(k, tone)}<span class="grow">${label}${sub ? `<span class="xs fog sub">${sub}</span>` : ""}</span><button class="switch" role="switch" aria-checked="${!!s[key]}" data-act="toggle" data-v="${key}" aria-label="${label}"></button></div>`;
  const chip = (tone, t) => `<span class="st"><i class="dot ${tone}"></i>${t}</span>`;
  return `<header class="top"><button class="orb glass" data-act="back" aria-label="Back">${I.back}</button></header>
    <h1 style="margin:0 4px 10px">Settings</h1>
    <div class="status">${chip(Sync.enabled() ? (Sync.status.state === "error" ? "drained" : "fresh") : "", Sync.enabled() ? `<span id="syncStat">${syncLabel()}</span>` : "Cloud sync off")}${chip(remOn ? "fresh" : "", remOn ? "Reminders on" : "Reminders off")}${chip(standalone() ? "fresh" : "steady", standalone() ? "Home Screen app" : "Running in Safari")}</div>

    <div class="sec">Training</div><div class="list">
      ${link("#builder", "plan", "t-gold", "Workouts and week", edited ? "Customized" : "Default")}
      <div class="fld">${ico("cycle", "t-gold")}<span class="grow">Cycle started</span><input type="date" value="${s.cycleStart}" data-act="cycle-date" aria-label="Week 1 of this cycle started"></div>
      ${act("cycle-now", "cycle", "t-gold", "Start a new cycle this week")}
      <div class="fld">${ico("bar", "t-gold")}<span class="grow">Bar weight</span><span class="unit"><input type="number" inputmode="decimal" value="${s.bar}" data-act="bar" aria-label="Bar weight in pounds"><span class="fog sm">lb</span></span></div>
      <div class="fld list-in">${ico("plates", "t-gold")}<span class="grow lbl">Dumbbells you own</span><span class="unit"><input type="text" value="${esc((s.dumbbells || []).join(", "))}" data-act="dbs-own" aria-label="Dumbbells you own, in pounds" style="text-align:right"><span class="fog sm">lb</span></span></div>
      <div class="fld list-in">${ico("plates", "t-gold")}<span class="grow lbl">Plates you own</span><span class="unit"><input type="text" value="${esc(plateList())}" data-act="plates-own" aria-label="Plates you own, in pounds" style="text-align:right"><span class="fog sm">lb</span></span></div></div>

    <p class="foot">For plates, list each size you own. If you only have a few of one, add how many pairs, like 45×2, 25×1, 10×2. Rep then only suggests weights you can actually load.</p>

    <div class="sec">During workouts</div><div class="list">${sw("sound", "sound", "t-iron", "Sounds")}${s.sound !== false ? sw("silent", "sound", "t-iron", "Play in silent mode", "Pauses your music when a sound plays") : ""}${sw("wake", "sun", "t-iron", "Keep screen awake")}</div>

    <div class="sec">Reminders</div>${remindersBlock()}

    <div class="sec">On your iPhone</div><div class="list">
      ${link("#widget", "widgets", "t-fresh", "Widgets", "Home and Lock Screen")}
      ${link("#watch", "watch", "t-fresh", "Apple Watch auto-sync")}
      ${link("#install", "phone", "t-fresh", "Install on iPhone", standalone() ? "Installed" : "How to")}</div>

    <div class="sec">Cloud sync</div>${Sync.enabled() ? `<div class="list">
      ${act("sync-now", "cloud", "t-sky", "Sync now")}
      ${act("sync-key", "key", "t-sky", "Use Rep on another device")}</div>
      <p class="foot">Workouts, check-ins and settings sync to your own Supabase database. Photos never leave this phone.</p>`
    : `<div class="list"><button class="r" data-act="sync-on">${ico("cloud", "t-sky")}<span class="grow"><span class="t">Turn on cloud sync</span><br><span class="s">Backs up your training and powers Watch sync, widgets and reminders</span></span><span class="chev">${I.chev}</span></button>
      ${act("sync-join", "key", "t-sky", "I already use Rep on another device")}</div>`}

    <div class="sec">Atlas</div><div class="about">${ico("atlas", "t-lilac")}<textarea data-act="about" rows="4" placeholder="Age, sports, goals, injuries, PT rules, equipment">${esc(s.about || "")}</textarea></div>
    <p class="foot">What Atlas knows about you. It stays on this phone and goes to Claude only when you tap Ask.</p>

    <div class="sec">Your data</div><div class="list">
      ${act("export", "up", "t-fog", "Export backup")}
      <label class="r" style="cursor:pointer">${ico("down", "t-fog")}<span class="grow t">Import backup</span><input type="file" accept="application/json,.json" data-act="import" hidden><span class="chev">${I.chev}</span></label>
      <button class="r" data-act="wipe">${ico("trash", "t-red")}<span class="grow t" style="color:var(--drained)">Erase everything</span></button></div>
    <p class="xs dim" style="text-align:center;margin-top:28px">Rep ${VERSION}</p>`;
};
// ── REMINDERS (web push from your Supabase database) ──
const REM_DEF = { lift: "15:30", bed: "21:45", gameEve: "20:00" };
const pushOK = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
function remindersBlock() {
  const R = get().settings.reminders || {};
  const msg = (t, d) => `<div class="list">${noteHTML({ tone: "info", t, d })}</div>`;
  if (!Sync.enabled()) return msg("Turn on cloud sync first", "Reminders are sent from your own database, so they need cloud sync. It's further down this page.");
  if (!pushOK() || !standalone()) return msg("Open Rep from your Home Screen", "In Safari, tap Share, then Add to Home Screen. Open Rep from that icon and you can turn reminders on here. Needs iOS 16.4 or later.");
  if (!R.on || Notification.permission !== "granted") return `<div class="list"><button class="r" data-act="push-on">${ico("bell", "t-coral")}<span class="grow"><span class="t">Turn on reminders</span><br><span class="s">A nudge on lift days, a lights-out reminder, and a heads-up the night before a game</span></span><span class="chev">${I.chev}</span></button></div>`;
  const row = (k, label, sub) => `<div class="fld">${ico("bell", "t-coral")}<span class="grow">${label}<span class="xs fog sub">${sub}</span></span><input type="time" value="${esc(R[k] || R.keep?.[k] || REM_DEF[k])}" data-act="rem-time" data-v="${k}" ${R[k] ? "" : "disabled"} aria-label="${label} time"><button class="switch" role="switch" aria-checked="${!!R[k]}" data-act="rem-on" data-v="${k}" aria-label="${label}"></button></div>`;
  return `<div class="list">${row("lift", "Lift", "Lift days, if not logged yet")}${row("bed", "Lights out", "30 min before bed")}${row("gameEve", "Night before a game", "From your calendar")}
    <button class="r indent" data-act="push-test"><span class="grow t">Send a test</span><span class="s">Arrives within 15 min</span></button><button class="r indent" data-act="push-off"><span class="grow" style="color:var(--fog)">Turn off reminders</span></button></div>`;
}
const b64u = (b) => { const p = (b + "=".repeat((4 - (b.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"), r = atob(p); return Uint8Array.from(r, (c) => c.charCodeAt(0)); };
async function subscribePush() {
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(Sync.VAPID_PUBLIC) }));
  await Sync.pushSubscribe(sub.toJSON());
  return reg;
}
async function enablePush() {
  try {
    const perm = await Notification.requestPermission(); // must be the first await after the tap
    if (perm !== "granted") return toast("Notifications are off for Rep. Turn them on in Settings, Notifications, Rep.");
    const reg = await subscribePush(), D = get();
    D.settings.reminders = { ...REM_DEF, ...(D.settings.reminders || {}), on: true }; save();
    reg.showNotification("Reminders are on", { body: "This is how Rep will nudge you. Change the times in Settings.", icon: "icons/icon-192.png", tag: "test" });
    keepScroll(render); toast("Reminders on");
  } catch (e) { toast(`Couldn't turn on reminders. ${errHint(e)}`); }
}
async function disablePush() {
  const D = get(); D.settings.reminders = { ...(D.settings.reminders || {}), on: false }; save(); keepScroll(render); toast("Reminders off");
  try { (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.unsubscribe(); } catch {}
}
function syncLabel() { const st = Sync.status; return st.state === "syncing" ? "Syncing…" : st.state === "error" ? `Didn't sync: ${st.error}` : st.at ? `Synced ${new Date(st.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : "On"; }
function keySheet() {
  sheet(`<h2 style="font-size:26px">Use Rep on another device</h2><p class="fog sm" style="margin:6px 0 12px">On the other device, open Rep, go to Settings, tap I already use Rep on another device, and paste this key. Keep it private: it's the only thing that unlocks your data.</p>
    <div class="pad" style="word-break:break-all;font:13px/1.5 ui-monospace,Menlo,monospace">${esc(get().settings.syncKey)}</div>
    <div class="stack"><button class="btn chalk block" data-act="copy" data-v="${esc(get().settings.syncKey)}">Copy key</button><button class="btn ghost block" data-act="close">Done</button></div>`);
}
function joinSheet() {
  sheet(`<h2 style="font-size:26px">Connect this device</h2><p class="fog sm" style="margin:6px 0 12px">Paste the sync key from Settings on your other device.</p><textarea id="joinKey" rows="3" placeholder="Sync key" style="font:14px ui-monospace,Menlo,monospace"></textarea>
    <div class="stack"><button class="btn chalk block" data-act="sync-join-go">Connect</button><button class="btn ghost block" data-act="close">Cancel</button></div>`);
}
function planSheet() {
  sheet(`<h2 style="font-size:26px">Edit plan</h2><p class="fog sm" style="margin:6px 0 10px">Change sets, reps, rest, exercises or the week. Keep each exercise's <b>id</b> the same so its history stays linked.</p>
    <textarea class="code" id="planTxt" spellcheck="false">${esc(JSON.stringify(plan(), null, 2))}</textarea>
    <div class="stack"><button class="btn chalk block" data-act="plan-save">Save plan</button><button class="btn ghost block" data-act="close">Cancel</button></div>`);
}
async function exportData() {
  const blob = new Blob([JSON.stringify({ app: "rep", version: VERSION, exported: new Date().toISOString(), data: get() }, null, 1)], { type: "application/json" });
  const file = new File([blob], `rep-backup-${iso()}.json`, { type: "application/json" });
  try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: "Rep backup" }); return; } } catch (e) { if (e.name === "AbortError") return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
}

// ── APPLE WATCH AUTO-SYNC (free, no taps: an iPhone Shortcuts automation) ──
VIEWS.watch = () => {
  const k = get().settings.syncKey || "", url = `${Sync.SUPABASE_URL}/rest/v1/rpc/health_upsert`;
  const copyRow = (label, val) => `<div class="fld" style="display:block"><div class="xs fog">${label}</div><div class="row" style="margin-top:4px"><code class="grow" style="font:12.5px/1.4 ui-monospace,Menlo,monospace;word-break:break-all">${esc(val)}</code><button class="chip" style="min-height:36px" data-act="copy" data-v="${esc(val)}">Copy</button></div></div>`;
  const step = (n, t, d) => `<li><b>${t}</b><p>${d}</p></li>`;
  const last = Object.entries(get().health).filter(([, h]) => h.src && h.src !== "manual").sort().pop();
  return `<header class="top"><button class="orb glass" data-act="back" aria-label="Back">${I.back}</button></header><div class="date" style="margin-left:4px">About 10 minutes, once</div><h1 style="margin:0 4px 8px">Apple Watch sync</h1>
    <p class="fog" style="margin:0 4px 14px">Apple Health has no web connector, and Rep is a web app, so a small iPhone app has to pass your data along. This setup is free and runs on its own.</p>
    ${last ? `<p class="okline"><i class="dot fresh"></i>Last Watch data: ${esc(parse(last[0]).toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" }))}${last[1].sl ? ", with sleep stages" : ", without sleep stages yet"}</p>` : ""}
    <div class="sec">What each score means</div>
    <dl class="meaning">
      <div><dt>Sleep</dt><dd><b>Apple's Sleep Score, rebuilt.</b> Apple doesn't let apps read it, so Rep scores the same things the same way: time asleep (50), falling asleep at your usual time (30) and wake-ups (20). Type Apple's number on the Sleep page any night and Rep corrects itself.</dd></div>
      <div><dt>About HRV</dt><dd><b>Useful as a trend, not a daily verdict.</b> Apple Watch takes HRV in short spot checks, so one morning's number is noisy. Rep averages the last 3 days and compares that with your own 3-week normal. A drop that lasts several days means real fatigue or stress; one low day usually doesn't.</dd></div>
      <div><dt>Recovery</dt><dd><b>Ready to train?</b> HRV and resting heart rate against your own last 3 weeks, plus sleep, soreness and the last 48 hours of training. It sets how hard today's workout is.</dd></div>
      <div><dt>Strain</dt><dd><b>How hard today was</b>, from 0 to 100. Lifts and practices you log plus everything the Watch saw. Your recovery sets today's target range.</dd></div>
      <div><dt>Energy bank</dt><dd><b>Your battery.</b> You wake up at your recovery score; every hour awake and every hard session drains it; only sleep refills it.</dd></div>
    </dl>
    ${k ? "" : `<div style="margin:14px 0 12px">${noteHTML({ tone: "watch", t: "Turn on cloud sync first", d: "In Settings, tap Turn on cloud sync, then come back here." })}</div>`}
    <div class="sec big">Automatic and free<span class="fog">recommended</span></div>
    <p class="fog" style="margin:0 4px 12px"><b style="color:var(--chalk)">Marrow</b> is a free app that reads Apple Health and sends new data to Rep in the background, several times a day, with no taps. iPhone decides the exact moments, so a phone that stays locked catches up the next time you unlock it.</p>
    <div class="list">${copyRow("Webhook URL", `${Sync.SUPABASE_URL}/functions/v1/health-import`)}${copyRow("Header name", "x-rep-key")}${copyRow("Header value: your sync key (private)", k || "Turn on sync first")}</div>
    <ol class="steps">
      ${step(1, "Get Marrow", `Free, no account. Download it from the App Store and let it read Apple Health. <a href="https://apps.apple.com/app/id6800819435" target="_blank" rel="noopener" style="color:var(--chalk);text-decoration:underline">Open in the App Store</a>`)}
      ${step(2, "New Automation", "In Marrow, tap <b>Automated</b>, then <b>New Automation</b>. Paste the URL above into <b>Address</b>. Set <b>Data</b> to <b>Health metrics</b>, format <b>JSON</b>, <b>Shape</b> <b>Nested</b>.")}
      ${step(3, "Add your key", "Under <b>Headers</b>, tap <b>Add header</b>: name <b>x-rep-key</b>, value your sync key from above.")}
      ${step(4, "Pick the metrics", "Sleep, heart rate variability, resting heart rate, heart rate, active energy, exercise time and steps. Optional, from Mist: dietary energy and protein.")}
      ${step(5, "Raw samples for sleep", "Under <b>More options</b>, set aggregation to <b>Raw samples</b> if it's offered. Rep then sees every sleep stage and can count wake-ups exactly. If you leave daily totals, it still works and Rep estimates wake-ups.")}
      ${step(6, "Every hour", "Set <b>Cadence</b> to every <b>1 hour</b>. Leave the date range on <b>Since last run</b>.")}
      ${step(7, "Test it", "Tap <b>Test connection</b>, then <b>Run now</b>. Open Rep and tap refresh on Health: your rings fill in. If Marrow shows an error about the key, copy it again from here.")}</ol>
    <p class="xs dim" style="margin:8px 6px 0">iPhone decides exactly when background apps run, so expect several updates a day rather than one on the hour. Free Marrow allows 3 connections at once; Rep uses 1. Health Auto Export also works with the same URL and header, but its automations cost extra.</p>
    <details class="alt"><summary>Free option: an iPhone Shortcut instead</summary>
    <p class="fog" style="margin:10px 4px 12px">Same data, no extra app, but it only runs at the times you set (and when you tap refresh on Health).</p>
    <div class="sec">You'll paste these into the shortcut</div><div class="list">${copyRow("URL", url)}${copyRow("apikey header", Sync.SUPABASE_KEY)}${copyRow("Your sync key (private)", k || "Turn on sync first")}</div>
    <div class="sec">Make the shortcut</div><ol class="steps">
      ${step(1, "New shortcut called Rep Health", "In Shortcuts, tap <b>+</b> and name it exactly <b>Rep Health</b>. The refresh button in Rep looks for that name.")}
      ${step(2, "Sleep stages", "Add <b>Find Health Samples</b>: type <b>Sleep Analysis</b>, Start Date <b>is in the last 1 day</b>, sort by <b>Start Date</b>, <b>Oldest First</b>. Then <b>Repeat with Each</b>, and inside it a <b>Text</b> action: <b>Value</b>;<b>Start Date</b>;<b>End Date</b> with semicolons between. Tap each date and set its format to <b>ISO 8601</b> with time. After <b>End Repeat</b>, add <b>Combine Text</b> with <b>New Lines</b>.")}
      ${step(3, "Hours asleep", "Add <b>Find Health Samples</b>: <b>Sleep Analysis</b>, last 1 day, Value is not <b>In Bed</b> or <b>Awake</b>. Then <b>Get Details → Duration</b> and <b>Calculate Statistics → Sum</b>.")}
      ${step(4, "HRV and resting heart rate", "<b>Find Health Samples</b> for <b>Heart Rate Variability</b> in the last 1 day, then <b>Calculate Statistics → Average</b>. Then <b>Find Health Samples</b> for <b>Resting Heart Rate</b>, Latest First, limit 1.")}
      ${step(5, "Today's activity", "Three more <b>Find Health Samples</b>, all with Start Date <b>is today</b>: <b>Active Energy</b> → Sum, <b>Exercise Time</b> → Sum, and <b>Heart Rate</b> → Average and a second Calculate Statistics → Maximum.")}
      ${step(6, "Build the message", "Add a <b>Dictionary</b>: <b>p_key</b> = your sync key, and <b>p_rows</b> = a dictionary with <b>sleep_samples</b> (step 2), <b>sleep</b> (step 3), <b>hrv</b>, <b>rhr</b>, <b>active</b>, <b>exmin</b>, <b>hravg</b>, <b>hrmax</b>. Optional, from Mist: <b>kcal</b> and <b>protein</b>.")}
      ${step(7, "Send it", "<b>Get Contents of URL</b>: paste the URL, Method <b>POST</b>, header <b>apikey</b> with the key above, Request Body <b>JSON</b> → the Dictionary.")}
      ${step(8, "Come back to Rep afterwards", "Add <b>If</b> Shortcut Input <b>is</b> <b>open</b>, and inside it <b>Open URLs</b> with <code>${esc(WEBAPP)}</code>. That way the refresh button brings you straight back, but the automations stay silent.")}
      ${step(9, "Run it twice a day", "In <b>Automation</b>, make two <b>Time of Day</b> automations, <b>8:00 AM</b> and <b>9:00 PM</b>, daily, <b>Run Immediately</b>, each with one action: <b>Run Shortcut → Rep Health</b>.")}
      ${step(10, "Test", "Tap play on Rep Health. A number like 1 means it worked. Open Rep: your rings fill in.")}</ol></details>
    <p class="xs dim" style="margin:10px 6px 0">Your sync key is like a password, so don't share screenshots of it. Sleep can come through in hours, minutes or seconds; Rep works out which.</p>`;
};
// ── HOME SCREEN WIDGET (Scriptable) ──────────────────
let widgetSrc = null;
const widgetScript = () => widgetSrc && widgetSrc.replace('const KEY = "";', `const KEY = "${get().settings.syncKey || ""}";`);
const WEBAPP = "webapp://lucagentilesoccer-blip.github.io/rep/";
VIEWS.widget = () => {
  const on = Sync.enabled(), step = (t, d) => `<li><b>${t}</b><p>${d}</p></li>`;
  const kinds = [["Today", "Leave it blank", "Today's workout. Large lists every lift with today's weights.", "Small, medium, large, Lock Screen"],
    ["Recovery", "ready", "Your score with sleep and HRV against your target.", "Small, medium, Lock Screen"],
    ["Week", "week", "Lifts done this week, sets, PRs and the last 4 weeks.", "Small, medium, Lock Screen circle"],
    ["Strength", "strength", "Estimated max on your main lifts and the 4-week change.", "Small, medium"]];
  return `<header class="top"><button class="orb glass" data-act="back" aria-label="Back">${I.back}</button></header><div class="date" style="margin-left:4px">Free, about 5 minutes</div><h1 style="margin:0 4px 8px">Widgets</h1>
    <p class="fog" style="margin:0 4px 18px">Four Rep widgets for your Home Screen and Lock Screen, all from one free app called Scriptable. Tap any of them and Rep opens.</p>
    ${on ? "" : `<div style="margin-bottom:14px">${noteHTML({ tone: "watch", t: "Turn on cloud sync first", d: "The widgets read your training from your own database. In Settings, tap Turn on cloud sync." })}</div>`}
    <div class="sec">The widgets</div><div class="list">${kinds.map(([t, p, d, z]) => `<div class="fld" style="display:block"><div class="row"><b class="grow" style="font-weight:650">${t}</b><span class="xs fog">${p === "Leave it blank" ? p : `Parameter: <b style="color:var(--chalk)">${p}</b>`}</span></div><p class="fog sm" style="margin-top:2px">${d}</p><p class="xs dim" style="margin-top:2px">${z}</p></div>`).join("")}</div>
    <div class="sec">Set it up</div>
    <ol class="steps">
      ${step("Get Scriptable", `Download <b>Scriptable</b> from the App Store. It's free. <a href="https://apps.apple.com/app/scriptable/id1405459188" target="_blank" rel="noopener" style="color:var(--chalk);text-decoration:underline">Open in the App Store</a>`)}
      ${step("Copy the script", "Tap <b>Copy widget script</b> at the bottom. Your sync key is already inside, so treat it like a password.")}
      ${step("Paste it into Scriptable", "Open Scriptable, tap <b>+</b>, and paste. Tap the title at the top and rename it <b>Rep</b>. Tap the play button to preview every widget, then tap <b>Done</b>.")}
      ${step("Make the Open Rep shortcut, in the Shortcuts app", "This one goes in Apple's <b>Shortcuts</b> app, not Scriptable. If you made an Open Rep script in Scriptable, delete it there. Tap <b>Copy link and open Shortcuts</b> below. In the new shortcut, tap <b>Search Actions</b>, add <b>Open URLs</b>, tap <b>URL</b> and paste. Tap the name at the top, call it exactly <b>Open Rep</b>, then tap <b>Done</b>.")}
      ${step("Add a widget", "Press and hold an empty spot on your Home Screen, tap <b>Edit</b>, then <b>Add Widget</b>. Search for <b>Scriptable</b>, pick a size and tap <b>Add Widget</b>.")}
      ${step("Point it at Rep", "Press and hold the widget, tap <b>Edit Widget</b>, set <b>Script</b> to <b>Rep</b>, and type a <b>Parameter</b> from the list above, or leave it blank for today's workout. Add as many as you like.")}
      ${step("Optional: Lock Screen", "Press and hold your Lock Screen, tap <b>Customize</b>, then <b>Lock Screen</b>. Tap the widget row, choose <b>Scriptable</b>, add the circle or the rectangle, then tap it to set the script and parameter.")}
    </ol>
    <p class="xs dim" style="margin:12px 6px 0">Widgets refresh about every 30 minutes. Your plan and week update whenever you open Rep, and sleep and HRV update when your Watch shortcut runs. A tap flashes the Shortcuts app for a moment on its way to Rep, and Rep opens on Today.</p>
    <div class="stack"><button class="btn chalk block" data-act="widget-copy" ${on ? "" : "disabled"}>Copy widget script</button><button class="btn block" data-act="shortcut-make">Copy link and open Shortcuts</button></div>`;
};
after.widget = () => { if (!widgetSrc) fetch("widget/rep-widget.js").then((r) => r.text()).then((t) => (widgetSrc = t)).catch(() => {}); };
function copyWidget() {
  if (!Sync.enabled()) return toast("Turn on cloud sync first");
  const done = () => { haptic(); toast("Copied. Now paste it into Scriptable."); };
  const fail = () => toast("Couldn't copy. Try again in a moment.");
  if (widgetSrc) return navigator.clipboard.writeText(widgetScript()).then(done, fail);
  // not loaded yet: hand Safari a promise so the copy still counts as part of your tap
  try {
    const blob = fetch("widget/rep-widget.js").then((r) => r.text()).then((t) => { widgetSrc = t; return new Blob([widgetScript()], { type: "text/plain" }); });
    navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]).then(done, fail);
  } catch { fail(); }
}

// ── INSTALL ON IPHONE ────────────────────────────────
VIEWS.install = () => {
  const on = standalone();
  const step = (t, d) => `<li><b>${t}</b><p>${d}</p></li>`;
  return `<header class="top"><button class="orb glass" data-act="back" aria-label="Back">${I.back}</button></header><div class="date" style="margin-left:4px">About 2 minutes, once</div><h1 style="margin:0 4px 8px">Put Rep on your iPhone</h1>
    <p class="fog" style="margin:0 4px 18px">${on ? "You're already running Rep from your Home Screen. These steps are here if you set it up on another phone." : "Rep installs straight from Safari. No App Store, no account, and it's free."}</p>
    <ol class="steps">
      ${step("Open Rep in Safari", "Go to <b>lucagentilesoccer-blip.github.io/rep</b> in Safari. Other browsers can work, but Safari is the one that supports reminders best.")}
      ${step("Open the share menu", "Tap the <b>•••</b> button next to the address bar, then <b>Share</b>. On older iPhones, tap the Share button at the bottom of the screen.")}
      ${step("Add to Home Screen", "Scroll down and tap <b>Add to Home Screen</b>. If you don't see it, tap <b>View More</b> first.")}
      ${step("Keep it a web app", "Leave <b>Open as Web App</b> turned on, check the name says Rep, then tap <b>Add</b>.")}
      ${step("Open it from the icon", "From now on, always open Rep from the Home Screen icon. It runs full screen and works offline. Safari keeps its own separate copy, so don't log workouts in both.")}
      ${step("Turn on cloud sync", "In Rep, tap the settings button on Today, then <b>Turn on cloud sync</b>. That backs up your training and lets Claude see it.")}
      ${step("Turn on reminders", "In Settings, tap <b>Turn on reminders</b>, then <b>Allow</b>. Then tap <b>Send a test</b>, which arrives within 15 minutes.")}
      ${step("Optional: Apple Watch auto-sync", "Settings, then <b>Apple Watch auto-sync</b>, walks you through a free Shortcuts automation that sends sleep, HRV and resting heart rate every morning.")}
    </ol>
    <div class="sec">Moving from Safari?</div><p class="fog sm" style="margin:0 4px">If you already logged workouts in Safari, turn on cloud sync there first. Then in the Home Screen app, choose <b style="color:var(--chalk)">I already use Rep on another device</b> and paste the sync key.</p>
    <div class="stack"><button class="btn chalk block" data-act="install-done">${on ? "Done" : "Got it"}</button></div>`;
};
// ── small sheets ─────────────────────────────────────
function healthSheet() {
  const h = B.healthOn(iso()) || {};
  sheet(`<h2 style="font-size:26px">Today's numbers</h2><p class="fog sm" style="margin:6px 0 12px">From the Health app or your Watch. Leave blank anything you don't have.</p>
    <div class="list"><div class="fld"><span>Sleep, hours</span><input type="number" step="0.25" inputmode="decimal" id="hSleep" value="${h.sleep ? (h.sleep / 60).toFixed(2) : ""}"></div>
    <div class="fld"><span>HRV, ms</span><input type="number" inputmode="numeric" id="hHrv" value="${h.hrv ?? ""}"></div>
    <div class="fld"><span>Resting HR, bpm</span><input type="number" inputmode="numeric" id="hRhr" value="${h.rhr ?? ""}"></div></div>
    <div class="stack"><button class="btn chalk block" data-act="health-save">Save numbers</button><button class="btn ghost block" data-act="close">Cancel</button></div>`);
}
function weighSheet() {
  const W = get().weights || [], last = W.length ? [...W].sort((a, b) => (a.date < b.date ? -1 : 1)).pop().lb : 165;
  sheet(`<h2 style="font-size:26px;text-align:center">Log bodyweight</h2><p class="fog sm" style="text-align:center;margin-top:4px">Same time of day each time, ideally first thing in the morning.</p>
    <div class="stepper"><button data-act="w-adj" data-v="-0.2" aria-label="Less">−</button><input id="wLb" class="plate" inputmode="decimal" value="${last}" aria-label="Weight in pounds" style="font-size:44px;width:170px;text-align:center;background:none;border:0"><button data-act="w-adj" data-v="0.2" aria-label="More">+</button></div>
    <div class="stack"><button class="btn chalk block" data-act="w-log">Save weight</button><button class="btn ghost block" data-act="close">Cancel</button></div>`);
}
let ld = null;
function loadSheet(evId) {
  const day = L.dayPlan(iso()), ev = (get().schedule || []).find((e) => e.id === evId);
  ld = ev ? { kind: ev.kind === "game" ? "game" : "practice", min: ev.end ? Math.max(15, Math.round((new Date(ev.end) - new Date(ev.start)) / 6e4 / 15) * 15) : 90, rpe: ev.kind === "game" ? 8 : 6, ev: ev.id, title: ev.title }
    : { kind: /game/i.test(day.night || "") ? "game" : "practice", min: /1 hr/.test(day.night || "") ? 60 : 90, rpe: 6 };
  sheet(`<div id="ldBody">${loadHTML()}</div>`);
}
function loadHTML() {
  const K = [["practice", "Practice"], ["game", "Game"], ["hoops", "Basketball"], ["cardio", "Cardio"], ["other", "Other"]];
  return `<h2 style="font-size:26px">Log a session</h2>${ld.title ? `<p class="fog sm" style="margin-top:4px">${esc(ld.title)}</p>` : ""}<div class="chips" style="margin-top:14px">${K.map(([k, n]) => `<button class="chip" data-act="ld-kind" data-v="${k}" aria-pressed="${ld.kind === k}">${n}</button>`).join("")}</div>
    <div class="sec">Minutes</div><div class="stepper"><button data-act="ld-min" data-v="-15" aria-label="15 minutes less">−</button><span class="plate" style="font-size:48px;min-width:130px;text-align:center">${ld.min}</span><button data-act="ld-min" data-v="15" aria-label="15 minutes more">+</button></div>
    <div class="sec">How hard was it? <span class="num" id="ldR">${ld.rpe} of 10</span></div><input type="range" min="1" max="10" value="${ld.rpe}" data-act="ld-rpe" aria-label="Effort from 1 to 10"><div class="scale"><span>1, easy</span><span>10, all-out</span></div>
    <div class="stack"><button class="btn chalk block" data-act="ld-save">Save session</button><button class="btn ghost block" data-act="close">Cancel</button></div>`;
}
async function photoSheet(id) {
  const p = (await Ph.all()).find((q) => q.id === id); if (!p) return;
  sheet(`<div class="date">${esc(fmt(p.date))}</div><img src="${Ph.url(p)}" alt="Progress photo" style="width:100%;border-radius:24px;margin:8px 0 4px;max-height:60vh;object-fit:contain;background:var(--well)">
    <div class="stack"><button class="btn block" data-act="close">Close</button><button class="btn danger block" data-act="photo-del" data-id="${p.id}">Delete photo</button></div>`);
}

function sheet(html) {
  $("#scrim")?.remove();
  const s = document.createElement("div"); s.className = "scrim"; s.id = "scrim";
  s.innerHTML = `<div class="sheet glass" role="dialog" aria-modal="true"><div class="grab"></div><div id="sheetBody">${html}</div></div>`;
  s.addEventListener("click", (e) => { if (e.target === s) closeSheet(); });
  document.body.appendChild(s); countUp(s);
}
function closeSheet() { const s = $("#scrim"); if (!s) return; s.id = ""; s.classList.add("out"); setTimeout(() => s.remove(), 220); }
function confirmSheet(title, body, ok, fn, danger = true) {
  sheet(`<h2 style="font-size:26px">${esc(title)}</h2><p class="fog" style="margin-top:8px">${esc(body)}</p><div class="stack"><button class="btn block ${danger ? "danger" : "chalk"}" id="okBtn">${esc(ok)}</button><button class="btn ghost block" data-act="close">Cancel</button></div>`);
  $("#okBtn").onclick = () => { closeSheet(); fn(); };
}
let toastT;
function toast(msg, kind = "") {
  // In a workout nothing pops up: Atlas says it in the dock.
  if (view === "workout" && get().active) return dockSay(msg);
  const t = $("#toast");
  t.textContent = msg.replace(/(\d) (lb|reps?)\b/g, "$1\u00a0$2"); t.className = `toast glass pill ${kind}`; clearTimeout(toastT);
  void t.offsetWidth; // start from the hidden state so it always animates in
  requestAnimationFrame(() => t.classList.add("on"));
  toastT = setTimeout(() => t.classList.remove("on"), 2200);
}
function keepScroll(fn) { const y = scrollY; fn(); scrollTo(0, y); }
// The real cause of runaway + and −: redrawing swapped out the button under your finger, so iOS sent "finger lifted"
// to a button that no longer existed and the hold never heard it. keepHeld puts the very same button back.
function keepHeld(root, fn) {
  const keep = held && root.contains(held.el) ? held.el : null; fn();
  if (keep) { const twin = root.querySelector(held.sel); if (twin && twin !== keep) twin.replaceWith(keep); else if (!twin) stopHold(); }
}
const reSheet = (id, html) => { const b = $(id); if (b) keepHeld(b, () => (b.innerHTML = html)); };

// ── one click handler ────────────────────────────────
document.addEventListener("click", (ev) => {
  const el = ev.target.closest("[data-act]"); if (!el) return;
  const act = el.dataset.act, v = el.dataset.v, D = get(), date = iso();
  unlockAudio();
  switch (act) {
    case "score-go": ev.preventDefault(); scoreGo(v); break;
    case "resume": location.hash = "workout"; break;
    case "games": D.settings.games[L.weekendKey(date)] = +v; save(); keepScroll(render); break;
    case "len": setLen(v === "1"); break;
    case "checkin": if (D.active) { confirmSheet("A workout's in progress", "Finish or discard it before starting another.", "Go to workout", () => (location.hash = "workout"), false); break; } openCheckin(el.dataset.key); break;
    case "checkin-only": openCheckin(null); break;
    case "ready-detail": location.hash = "score/recovery"; break;
    case "apple-sleep": { const v = $("#appleSleep").value, d = iso(), h = (D.health[d] ||= {}); if (v === "") delete h.apple; else h.apple = Math.max(0, Math.min(100, Math.round(+v))); save(); Sync.sendHealth([{ date: d, apple_sleep: h.apple ?? null, src: "manual" }]).catch(() => {}); haptic(); toast(v === "" ? "Using Rep's estimate" : "Matched to Apple"); keepScroll(render); break; }
    case "watch-sync": { haptic(); if (!Sync.enabled()) { location.hash = "watch"; break; } el.classList.add("spin"); Sync.syncNow().then(() => { softRefresh(); toast(Sync.status.state === "error" ? `Couldn't sync. ${errHint({ message: Sync.status.error })}` : "Up to date"); }).catch(() => toast("Couldn't reach your database. Check your connection and try again.")).finally(() => el.classList.remove("spin")); break; }
    case "open-routine": location.hash = `routine/${el.dataset.key}`; break;
    case "ci-area": ci.areas = ci.areas.includes(v) ? ci.areas.filter((a) => a !== v) : [...ci.areas, v]; el.setAttribute("aria-pressed", ci.areas.includes(v)); reSheet("#ciDyn", ciDyn()); break;
    case "ci-sleep": ci.sleep = Math.min(12, Math.max(3, ci.sleep + +v)); $("#ciSleep").textContent = `${ci.sleep.toFixed(1)}h`; reSheet("#ciDyn", ciDyn()); break;
    case "ci-flag": ci.flags = [...new Set([...ci.flags, plan().redFlags[+v]])]; reSheet("#sheetBody", ciHTML()); break;
    case "ci-flag-clear": ci.flags = []; reSheet("#sheetBody", ciHTML()); break;
    case "ci-go": startWorkout(v); break;
    case "ci-save": commitCheckin(); closeSheet(); render(); toast("Checked in"); break;
    case "dial": dialSheet(+el.dataset.i, +el.dataset.j, el.dataset.f); break;
    case "dial-adj": dialAdj(+v); haptic(); break;
    case "dial-set": dial.v = +v; reSheet("#dialBody", dialHTML()); haptic(); break;
    case "dial-ok": dialOk(); break;
    case "set-tap": setSheet(+el.dataset.i, +el.dataset.j); break;
    case "set-undo": closeSheet(); unlogSet(+el.dataset.i, +el.dataset.j); break;
    case "ex-more": exMore(+el.dataset.i); break;
    case "ex-skip": { const i = +el.dataset.i, e = D.active.ex[i]; if (D.active.ex.length < 2) { closeSheet(); break; } closeSheet(); D.active.ex.splice(i, 1); (D.active.skipped ||= []).push({ e, i }); D.active.focus = null; save(); wRender(true); toast(`Skipped ${e.name}. Tap the title to bring it back.`); break; }
    // a skipped exercise waits in the workout sheet; bringing it back puts it where it was and makes it the one you're on
    case "w-unskip": { const k = +el.dataset.k, { e, i } = D.active.skipped.splice(k, 1)[0], at = Math.min(i, D.active.ex.length); D.active.ex.splice(at, 0, e); D.active.focus = at; save(); closeSheet(); render(); app.querySelector(".ex.now")?.classList.add("arrive"); toast(`${e.name} is back`); break; }
    case "set-pop": { const e = D.active.ex[+el.dataset.i]; if (e.sets.length > 1 && !e.sets.at(-1).done) e.sets.pop(); save(); closeSheet(); wRender(); break; }
    case "log-next": logNext(); break;
    case "dock-why": { const n = nextSet(), i = ask && dk.mode !== "lift" ? D.active.ex.indexOf(ask.e) : n?.i ?? -1; if (i >= 0) whySheet(i); break; }
    case "rest-eff": { if (!ask) break; ask.s.rpe = ask.s.rpe === v ? undefined : v; save(); haptic(); keepScroll(() => render(true)); break; }
    case "rest-use": { const e = ask?.e || nextSet()?.e; if (!e) break; e.sets.forEach((q) => { if (!q.done) q.w = +v; }); save(); haptic(); wRender(); break; }
    case "day": haptic(); daySheet(v); break;
    case "other-workouts": otherWorkouts(); break;
    case "am-swap": haptic(); amSwap(); break;
    case "am-set": { const m = (D.settings.amPick ||= {}), d = iso(), k = el.dataset.key; if (k) m[d] = k; else delete m[d]; Object.keys(m).forEach((x) => { if (x < d) delete m[x]; }); save(); haptic(); closeSheet(); keepScroll(render); break; }
    case "eff": { const q = D.active.ex[+el.dataset.i].sets[+el.dataset.j]; q.rpe = q.rpe === v ? undefined : v; el.parentElement.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === q.rpe)); save(); if (q.rpe) haptic(); keepScroll(render); break; }
    case "ex-open": $(`#ex${el.dataset.i}`).classList.toggle("open"); break;
    case "set-add": { const e = D.active.ex[+el.dataset.i]; const last = e.sets[e.sets.length - 1]; e.sets.push({ w: last?.w ?? "", r: "", done: false, ghost: last?.ghost || "" }); save(); closeSheet(); wRender(); toast(`${e.sets.length} sets`); break; }
    case "set-del": { const e = D.active.ex[+el.dataset.i]; if (e.sets.length > 1) e.sets.splice(+el.dataset.j, 1); save(); closeSheet(); wRender(); break; }
    case "swap": closeSheet(); setTimeout(() => swapSheet(+el.dataset.i), 230); break;
    case "swap-to": swapTo(+el.dataset.i, el.dataset.id, el.dataset.name); break;
    case "plates": if ($("#scrim")) { closeSheet(); setTimeout(() => plateSheet(v), 230); } else plateSheet(v); break;
    case "pl-adj": plateStep(+v); haptic(); reSheet("#plateBody", plateHTML()); break;
    case "pl-set": plateW = +v; reSheet("#plateBody", plateHTML()); break;
    case "w-plan": workoutSheet(); break;
    case "w-notes": notesSheet(); break;
    case "ex-why": whySheet(+el.dataset.i); break;
    case "w-jump": D.active.focus = +el.dataset.i; save(); closeSheet(); render(); app.querySelector(".ex.now")?.classList.add("arrive"); scrollTo({ top: 0, behavior: calm() ? "auto" : "smooth" }); break;
    case "focus": D.active.focus = +el.dataset.i; save(); render(); app.querySelector(".ex.now")?.classList.add("arrive"); scrollTo({ top: 0, behavior: calm() ? "auto" : "smooth" }); break;
    case "wu": { const i = +el.dataset.i, k = +el.dataset.k; D.active.wu = { ...(D.active.wu || {}) }; const arr = [...(D.active.wu[i] || [])]; arr[k] = !arr[k]; D.active.wu[i] = arr; el.classList.toggle("on", arr[k]); el.setAttribute("aria-pressed", arr[k]); if (arr[k]) haptic(); save(); break; }
    case "w-finish": finishSheet(); break;
    case "w-save": saveWorkout(); break;
    case "w-quit": confirmSheet("Discard this workout?", "Nothing from this session will be saved.", "Discard workout", () => { D.active = null; ask = null; save(); stopRest(); location.hash = "today"; }); break;
    case "rest-adj": haptic(); rest.end = Math.max(Date.now(), rest.end) + +v * 1000; rest.total = Math.max(rest.total, Math.ceil((rest.end - Date.now()) / 1000)); if (rest.fired) { rest.fired = false; rest.lastSec = null; clearInterval(rest.t); rest.t = setInterval(restTick, 200); } $("#rest").classList.remove("go"); restLine(); restTick(); break;
    case "rest-skip": haptic(); stopRest(); break;
    case "rtick": {
      if (ev.target.closest(".timer-btn")) break;
      const k = `${date}:${arg}`, list = new Set(D.checks[k] || []), id = el.dataset.id;
      list.has(id) ? list.delete(id) : list.add(id); D.checks[k] = [...list]; save();
      el.setAttribute("aria-checked", list.has(id)); if (list.has(id)) haptic(); const n = plan().sessions[arg].ex.length;
      $("#rcount").textContent = `${list.size} of ${n}`; if (list.size === n) toast("Routine done"); break;
    }
    case "hold": { startRest(+v, el.dataset.n, "Hold"); const row = el.closest(".check"), c = $("#rest");
      // if the card lands on the row you tapped, scroll the row up above it
      requestAnimationFrame(() => { const top = innerHeight - parseFloat(getComputedStyle(c).bottom) - c.offsetHeight, b = row?.getBoundingClientRect().bottom; if (b > top - 12) scrollBy({ top: b - top + 24, behavior: calm() ? "auto" : "smooth" }); });
      break; }
    case "rf-start": rfStart(arg); scrollTo(0, 0); break;
    case "rf-go": rfPhase("lead", plan().sessions[rf.key].ex[rf.i].lead ?? 3); break;
    case "rf-pause": if (rf.phase === "hold") { clearInterval(rf.timer); sound("go"); rfAdvance(); } else { clearInterval(rf.timer); rfPhase("hold", plan().sessions[rf.key].ex[rf.i].secs); } break;
    case "rf-next": rfAdvance(); break;
    case "rf-skip": { const S = plan().sessions[rf.key]; clearInterval(rf.timer); rf.step = stepsOf(S.ex[rf.i]).n - 1; rf.phase = "idle"; const ticks = get().checks[`${iso()}:${rf.key}`] || []; const nx = S.ex.findIndex((x, k) => k > rf.i && !ticks.includes(x.id)); if (nx < 0) { rf.phase = "done"; } else { rf.i = nx; rf.step = 0; } render(); break; }
    case "rf-exit": clearInterval(rf?.timer); rf = null; render(); break;
    case "rf-close": clearInterval(rf?.timer); rf = null; location.hash = "today"; break;
    case "rest-mini": $("#rest").classList.toggle("mini"); restRoom(); haptic(); break;
    case "back": history.length > 1 ? history.back() : (location.hash = "today"); break;
    case "load-log": loadSheet(el.dataset.ev); break;
    case "ld-kind": ld.kind = v; if (v === "game") ld.min = Math.max(ld.min, 80); reSheet("#ldBody", loadHTML()); break;
    case "ld-min": ld.min = Math.max(15, Math.min(240, ld.min + +v)); reSheet("#ldBody", loadHTML()); break;
    case "ld-save": D.loads.push({ id: uid(), date, kind: ld.kind, min: ld.min, rpe: ld.rpe, ev: ld.ev || null }); save(); closeSheet(); keepScroll(render); toast("Session logged"); break;
    case "health-edit": healthSheet(); break;
    case "health-save": { const row = { date, sleep: $("#hSleep").value === "" ? undefined : +$("#hSleep").value * 60, hrv: $("#hHrv").value, rhr: $("#hRhr").value }; B.ingestHealth(row, "manual"); Sync.sendHealth([{ ...row, src: "manual" }]).catch(() => {}); } closeSheet(); keepScroll(render); toast("Numbers saved"); break;
    case "health-pull": B.pullHealth().then((n) => { render(); toast(`Synced ${n} day${n === 1 ? "" : "s"}`); }).catch((e) => toast(`Couldn't sync. ${errHint(e)}`)); break;
    case "weigh": weighSheet(); break;
    case "w-adj": { const i = $("#wLb"); i.value = (Math.round((+i.value + +v) * 10) / 10).toFixed(1); break; }
    case "w-log": { const lb = +$("#wLb").value; if (lb > 50 && lb < 500) { D.weights = (D.weights || []).filter((w) => w.date !== date); D.weights.push({ date, lb }); save(); closeSheet(); keepScroll(render); toast("Weight saved"); } else toast("Enter your weight in pounds"); break; }
    case "photo": photoSheet(el.dataset.id); break;
    case "photo-del": Ph.remove(el.dataset.id).then(() => { closeSheet(); keepScroll(render); toast("Photo deleted"); }); break;
    case "recap": shareRecap(); break;
    case "pick-ex": pickEx = v; keepScroll(render); break;
    case "atlas-suggest": closeSheet(); atlasSendMsg(v); break;
    case "atlas-apply": atlasApply(el.dataset.m, +el.dataset.i); break;
    case "atlas-more": atlas.more = !atlas.more; keepScroll(render); break;
    case "atlas-card": { const c = atlas.cards?.[+v]; if (c) sheet(`<div class="nk">${c.k === "week" ? "Weekly check-in" : "Atlas noticed"}</div><h2 style="font-size:28px;margin:2px 0 12px">${esc(c.t)}</h2><div class="mb">${fmtMsg(String(c.d || ""))}</div><div class="stack"><button class="btn chalk block" data-act="atlas-suggest" data-v="${esc(`Tell me more about this: ${c.t}`)}">Ask Atlas about this</button><button class="btn ghost block" data-act="close">Close</button></div>`); break; }
    case "atlas-memory": memorySheet(); break;
    case "atlas-fact": factSheet(+v); break;
    case "atlas-tell": tellSheet(); break;
    case "atlas-tell-save": { const t = ($("#memIn")?.value || "").trim().replace(/\s+/g, " ").slice(0, 200); if (!t) { $("#memIn")?.focus(); break; }
      if (!Sync.enabled()) { toast("Turn on cloud sync in Settings so Atlas can keep this"); break; }
      D.atlasTold = [...(D.atlasTold || []), { t, at: Date.now() }].slice(-10); save(true); closeSheet(); keepScroll(render); atlasSendMsg(`Remember this: ${t}`, { cmd: "remember", t }); break; }
    case "atlas-forget": { const f = atlas.facts?.[+v]; if (!f) break;
      if (!f.pending && !Sync.enabled()) { toast("Turn on cloud sync in Settings so Atlas can forget this"); break; }
      if (f.pending) D.atlasTold = (D.atlasTold || []).filter((x) => x.t !== f.t); else D.atlasForgot = [...(D.atlasForgot || []), f.id].slice(-40);
      save(true); closeSheet(); keepScroll(render); toast("Forgotten");
      if (!f.pending) atlasSendMsg(`Forget this: ${f.t}`, { cmd: "forget", id: f.id, t: f.t }); break; }
    case "atlas-new": { const ids = (D.atlas || []).map((m) => m.id).filter((x) => typeof x === "number"); D.atlasCleared = Math.max(D.atlasCleared || 0, ...ids); save(true); keepScroll(render); toast("New chat"); break; }
    case "ask": askClaude(false); break;
    case "ask-copy": askClaude(true); break;
    case "hist": histSheet(el.dataset.id); break;
    case "hist-del": confirmSheet("Delete this workout?", "This can't be undone.", "Delete workout", () => { D.sessions = D.sessions.filter((s) => s.id !== el.dataset.id); save(); render(); toast("Workout deleted"); }); break;
    case "toggle": D.settings[v] = !D.settings[v]; save(); el.setAttribute("aria-checked", D.settings[v]); break;
    case "cycle-now": D.settings.cycleStart = iso(mondayOf(new Date())); save(); render(); toast("New cycle starts this week"); break;
    case "plan-edit": planSheet(); break;
    case "plan-builder": location.hash = "builder"; break;
    case "plan-save": try { const p = JSON.parse($("#planTxt").value); if (!p.sessions || !p.week || !p.cycle || !p.rules) throw new Error("it needs sessions, week, cycle and rules"); D.planOverride = p; save(); closeSheet(); render(); toast("Plan saved"); } catch (e) { toast(e instanceof SyntaxError ? "Plan not saved. The text isn't valid JSON, so check for a missing comma or bracket." : `Plan not saved: ${e.message}`); } break;
    case "plan-reset": confirmSheet("Use the default plan?", "Your edited plan gets replaced by the one in the app's code.", "Use default plan", () => { D.planOverride = null; save(); render(); }); break;
    case "export": exportData(); break;
    case "wipe": confirmSheet("Erase everything?", "All workouts, check-ins and settings on this phone get deleted. Export a backup first.", "Erase everything", () => { wipe(); render(); toast("Everything erased"); }); break;
    case "body-mode": bodyMode = v; keepScroll(render); break;
    case "body-all": bodyAll = !bodyAll; keepScroll(render); break;
    case "muscle": muscleSheet(v); break;
    case "ex-info": if ($("#scrim")) { closeSheet(); setTimeout(() => exInfo(v), 230); } else exInfo(v); break;
    case "lib-m": libM = v; document.querySelectorAll("[data-act=lib-m]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === v)); $("#libList").innerHTML = libRows(); break;
    case "bd-new": { const P = editPlan(), k = `custom-${uid()}`; P.sessions[k] = { kind: "lift", title: "New workout", sub: "", ex: [] }; save(); bd = null; location.hash = `edit/${k}`; break; }
    case "bd-cancel": bd = null; history.back(); break;
    case "bd-save": { const P = editPlan(); P.sessions[bd.key] = bd.S; save(); bd = null; haptic(); toast("Workout saved"); history.back(); break; }
    case "bd-remove": confirmSheet("Delete this workout?", "It's removed from your plan. Past logs stay in your history.", "Delete workout", () => { const P = editPlan(); delete P.sessions[bd.key]; for (const d of Object.keys(P.week)) if (P.week[d].lift === bd.key) P.week[d].lift = null; save(); bd = null; location.hash = "builder"; }); break;
    case "bd-up": case "bd-down": { const i = +v, j = act === "bd-up" ? i - 1 : i + 1, a = bd.S.ex; [a[i], a[j]] = [a[j], a[i]]; keepScroll(render); break; }
    case "bd-del": bd.S.ex.splice(+v, 1); keepScroll(render); break;
    case "bd-sets": { const e = bd.S.ex[+el.dataset.i]; e.sets = Math.max(1, Math.min(10, (e.sets || 1) + +v)); keepScroll(render); break; }
    case "bd-rest": { const e = bd.S.ex[+el.dataset.i]; e.rest = Math.max(0, Math.min(600, (e.rest || 0) + +v)); keepScroll(render); break; }
    case "bd-ss": { const e = bd.S.ex[+v]; e.ss = !e.ss; keepScroll(render); break; }
    case "bd-add": pickerSheet(); break;
    case "bd-pick": { const x = EXERCISES[v], lift = bd.S.kind === "lift"; bd.S.ex.push(lift ? { id: v, name: x.name, sets: 3, reps: "8-12", rir: "1-2", rest: 90, group: GROUP_OF(x.muscles), log: true, muscles: x.muscles, bar: !!x.bar, db: !!x.db } : { id: v, name: x.name, reps: "2 × 10", group: GROUP_OF(x.muscles) }); closeSheet(); keepScroll(render); toast(`Added ${x.name}`); break; }
    case "sync-on": D.settings.syncKey = Sync.newKey(); save(true); toast("Cloud sync on"); Sync.syncNow().then(() => { keepScroll(render); toast(Sync.status.state === "ok" ? "Synced" : `Couldn't sync. ${errHint({ message: Sync.status.error })}`); }); keepScroll(render); break;
    case "sync-now": Sync.syncNow().then(() => { keepScroll(render); toast(Sync.status.state === "ok" ? "Synced" : `Couldn't sync. ${errHint({ message: Sync.status.error })}`); }); break;
    case "sync-key": keySheet(); break;
    case "sync-join": joinSheet(); break;
    case "sync-join-go": { const k = $("#joinKey").value.trim(); if (k.length < 32) { toast("That key looks too short"); break; } D.settings.syncKey = k; save(true); closeSheet(); Sync.syncNow().then(() => { render(); toast(Sync.status.state === "ok" ? "Connected and synced" : `Couldn't connect. ${errHint({ message: Sync.status.error })}`); }); break; }
    case "push-on": enablePush(); break;
    case "widget-copy": copyWidget(); break;
    case "shortcut-make": navigator.clipboard.writeText(WEBAPP).catch(() => {}).finally(() => { toast("Link copied"); setTimeout(() => (location.href = "shortcuts://create-shortcut"), 500); }); break;
    case "install-done": D.settings.installSeen = true; save(); navDir = "prev"; location.hash = "today"; break;
    case "push-off": disablePush(); break;
    case "push-test": D.settings.reminders.test = date; save(); toast("Test on its way. It arrives within 15 minutes."); break;
    case "rem-on": { const R = D.settings.reminders; if (R[v]) { R.keep = { ...(R.keep || {}), [v]: R[v] }; R[v] = ""; } else R[v] = R.keep?.[v] || REM_DEF[v]; save(); keepScroll(render); break; }
    case "copy": navigator.clipboard.writeText(v).then(() => toast("Copied")).catch(() => toast("Couldn't copy. Press and hold to select it.")); break;
    case "close": closeSheet(); break;
  }
});
document.addEventListener("change", async (ev) => {
  const t = ev.target, D = get(), a = t.dataset.act;
  if (a === "rem-time" && t.value) { D.settings.reminders[t.dataset.v] = t.value; save(); toast("Reminder time saved"); }
  if (a === "cycle-date" && t.value) { D.settings.cycleStart = t.value; save(); toast("Cycle date saved"); }
  if (a === "bar" && +t.value > 0) { D.settings.bar = +t.value; save(); toast("Bar weight saved"); }
  if (a === "dbs-own") { const v = t.value.split(/[,\s]+/).map(Number).filter((n) => n > 0); if (v.length) { D.settings.dumbbells = v.sort((x, y) => x - y); save(); toast("Dumbbells saved"); } }
  if (a === "plates-own") { // "45, 25, 10" or with pairs you own: "45x2, 25x1, 10x2"
    const items = t.value.split(/[,;]+/).map((q) => q.trim().match(/^(\d+(?:\.\d+)?)\s*(?:[x×*]\s*(\d+))?/i)).filter(Boolean);
    if (items.length) { D.settings.plates = items.map((m) => +m[1]).sort((x, y) => y - x); D.settings.plateCounts = Object.fromEntries(items.filter((m) => m[2]).map((m) => [+m[1], +m[2]])); save(); toast("Plates saved"); }
  }
  if (a === "wk-lift" || a === "wk-am") { const P = editPlan(), d = t.dataset.v; P.week[d] = { ...(P.week[d] || {}), [a === "wk-lift" ? "lift" : "am"]: t.value || null }; save(); toast("Week updated"); }
  if (a === "health-url") { D.settings.healthUrl = t.value.trim(); save(); toast(t.value ? "Sync address saved" : "Health sync off"); }
  if (a === "photo-add" && t.files[0]) { await Ph.add(t.files[0], iso()); keepScroll(render); toast("Photo saved to this phone"); }
  if (a === "import" && t.files[0]) { try { const j = JSON.parse(await t.files[0].text()); const d = j.data || j; if (!Array.isArray(d.sessions)) throw 0; replaceAll(d); render(); toast(`Imported ${d.sessions.length} workouts`); } catch { toast("That file isn't a Rep backup"); } }
});
document.addEventListener("input", (ev) => {
  const t = ev.target, a = t.dataset.act;
  if (a === "ci-level") { ci.level = +t.value; const n = $("#ciNum"); n.textContent = ci.level; n.style.color = COL[vTone(L.soreVerdict(ci.level))]; reSheet("#ciDyn", ciDyn()); }
  if (a === "ld-rpe") { ld.rpe = +t.value; $("#ldR").textContent = `${ld.rpe} of 10`; }
  if (a === "lib-q") { libQ = t.value; $("#libList").innerHTML = libRows(); }
  if (a === "pick-q") $("#pickList").innerHTML = pickRows(t.value);
  if (a === "bd-title") bd.S.title = t.value;
  if (a === "bd-sub") bd.S.sub = t.value;
  if (a === "bd-reps") bd.S.ex[+t.dataset.i].reps = t.value;
  if (a === "about") { get().settings.about = t.value; saveSoon(); Sync.saveAbout(t.value); }
});
// a light tap under your thumb for anything that switches what you're looking at
document.addEventListener("click", (ev) => { if (ev.target.closest(".seg button, .sctabs a, .rcell, .mring, .bscores a, .ebank, .rfsegs, .tabs a")) haptic(); }, true);
document.addEventListener("keydown", (ev) => { if ((ev.key === " " || ev.key === "Enter") && ["rtick", "ex-open", "photo", "muscle"].includes(ev.target.dataset?.act)) { ev.preventDefault(); ev.target.click(); } });

let lastDay = iso();
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  wake(view === "workout"); if (rest.on) { restTick(); if (rest.on) restLine(); }
  if (iso() !== lastDay) { lastDay = iso(); if (view !== "workout") render(); }
  if (get().settings.healthUrl) B.pullHealth().then(softRefresh).catch(() => {});
  if (Sync.enabled()) Sync.syncNow().then(softRefresh);
});
if (get().settings.healthUrl) B.pullHealth().then(softRefresh).catch(() => {});
if (Sync.enabled()) Sync.syncNow().then(softRefresh);
Sync.onSynced(() => { const el = $("#syncStat"); if (el) el.textContent = syncLabel(); });

// summary for the Scriptable Home Screen widget: today plus the next 6 days, readiness and the week so far
Sync.setWidgetSource(() => {
  const date = iso(), r = B.readiness(date), P = plan(), ls = L.lifts(), set = get().settings;
  const addD = (k) => iso(new Date(parse(date).getTime() + k * 864e5 + 3600e3));
  const days = Array.from({ length: 7 }, (_, k) => {
    const d = addD(k), day = L.dayPlan(d), S = day.lift ? P.sessions[day.lift] : null, did = liftOn(d); // a switched workout shows as the one you did
    return { date: d, title: did ? did.title : S ? S.title : day.weekend && day.games == null ? "Weekend" : "Rest day", kind: did || S?.kind === "lift" ? "lift" : S ? "routine" : "rest", lifts: did ? did.ex.filter((e) => e.sets.some((x) => x.done)).length : S?.kind === "lift" ? S.ex.filter((e) => e.sets).length : 0, am: day.am ? P.sessions[day.am]?.title || null : null, after: !day.weekend };
  });
  // today's lifts with the weights Rep would suggest, for the large widget
  const today = L.dayPlan(date), TS = today.lift ? P.sessions[today.lift] : null;
  let ex = [];
  if (TS?.kind === "lift") { try { ex = L.buildWorkout(today.lift, { date, full: set.fullDay, ready: r?.score }).ex.map((e) => ({ n: e.name, s: `${e.sets.length}×${String(e.reps).replace(/\s/g, "")}`, w: e.target || null })); } catch {} }
  // last 28 days: 2 = lift, 1 = routine or practice, 0 = nothing
  const liftDays = new Set(ls.map((q) => q.date)), other = new Set([...Object.entries(get().checks).filter(([, q]) => q.length).map(([k]) => k.split(":")[0]), ...get().loads.map((l) => l.date)]);
  const heat = Array.from({ length: 28 }, (_, k) => { const d = addD(k - 27); return liftDays.has(d) ? 2 : other.has(d) ? 1 : 0; });
  // strength: your most-logged lifts, estimated max now and the change over 4 weeks
  const month = addD(-28), strength = L.loggedExercises().map(({ id, name }) => { const h = L.exerciseHistory(id); const recent = h.filter((x) => x.date >= month); return { n: name, now: h[h.length - 1].e1rm, ch: recent.length > 1 ? recent[recent.length - 1].e1rm - recent[0].e1rm : 0, k: h.length }; })
    .sort((a, b) => b.k - a.k).slice(0, 3).map(({ k, ...x }) => x);
  const rc = B.recap(date), h = B.healthOn(date) || {};
  return { at: Date.now(), date, ready: r ? { date, score: r.score, key: BAND[r.key], t: r.t } : null, week: L.weekCount(date), planned: L.plannedLiftsPerWeek(), streak: L.streak(date),
    lastLift: ls.length ? ls[ls.length - 1].date : null, days, ex, heat, strength, sets: rc.sets, prs: rc.prs.length, atlas: atlasLine(r), sleepTarget: P.rules.sleepTarget || 8, sleep: h.sleep || null, hrv: h.hrv || null,
    scores: (() => { try { const S = scoresNow(date); return { sleep: S.sleep?.score ?? null, sleepParts: S.sleep?.parts?.map((p) => `${p.k} ${Math.round(p.v)}/${p.max} (${p.d})`) || [], stages: S.sleep?.sl ? { deep: S.sleep.sl.deep, rem: S.sleep.sl.rem, core: S.sleep.sl.core, awake: S.sleep.sl.awake, wakeups: S.sleep.sl.wakeups } : null, recovery: S.rec?.score ?? null, strain: S.strain.pct, strainTarget: S.strain.target, energyNow: S.energy.now, energyAtBed: S.energy.atBed }; } catch { return null; } })(),
    forecast: (() => { const st = L.strengthToday(date), tm = B.tomorrow(date), ps = L.predictionStats(date); return { predictions: ps.ready ? { within1: ps.within1, sets: ps.n, recent: ps.recent, earlier: ps.earlier } : null, recovery: (() => { const r = B.readiness(date); return r ? { score: r.score, signals: r.signals, confidence: r.confidence } : null; })(), strengthPct: st ? Math.round(st.pct * 100) : null, learnedFrom: st?.n || 0, tomorrowUsual: tm?.usual.score ?? null, tomorrowWithTargetSleep: tm?.best.score ?? null, usualSleepMin: tm ? Math.round(tm.usualMin) : null }; })() };
});

// what Rep has learned from your full history goes to Atlas with every sync (js/learn.js)
Sync.setLearnSource(() => Learn.atlasDigest());

// keep the push subscription fresh (Apple can rotate it)
if (pushOK() && get().settings.reminders?.on && Notification.permission === "granted" && Sync.enabled()) subscribePush().catch(() => {});

// ── touch gestures ───────────────────────────────────
// Swipe between tabs · swipe from the left edge to go back · drag a sheet or the rest timer down to close it
// · swipe a set right to tick it, left to delete it · hold + or − to repeat.
let G = null;
const NOSWIPE = "input, textarea, select, .hscroll, .chips-row, .seg, .chips, .platebar";
document.addEventListener("touchstart", (ev) => {
  G = null; if (ev.touches.length > 1) return;
  const t = ev.touches[0], tg = ev.target, sh = tg.closest(".sheet");
  let kind = null, el = app;
  if (sh) { if (!tg.closest("input, textarea, select") && sh.scrollTop <= 0) { kind = "sheet"; el = sh; } }
  else if (tg.closest("#rest")) { kind = "rest"; el = $("#rest"); }
  else if (tg.closest(".slot-in")) { const sl = tg.closest(".slot"); if (view === "workout" && !sl.classList.contains("done")) { kind = "set"; el = tg.closest(".slot-in"); } }
  else if (tg.closest("#app") && !tg.closest(NOSWIPE)) {
    if (FOCUS.includes(view) && !["workout", "edit"].includes(view) && t.clientX < 30) kind = "back";
    else if (TABS.includes(view) || view === "score") kind = "page";
  }
  if (kind) G = { kind, el, x: t.clientX, y: t.clientY, t0: performance.now(), dx: 0, dy: 0, lock: null };
}, { passive: true });
document.addEventListener("touchmove", (ev) => {
  if (!G) return;
  const t = ev.touches[0]; G.dx = t.clientX - G.x; G.dy = t.clientY - G.y;
  if (!G.lock) {
    if (Math.abs(G.dx) < 8 && Math.abs(G.dy) < 8) return;
    const horiz = Math.abs(G.dx) > Math.abs(G.dy) * 1.2;
    const ok = G.kind === "sheet" || G.kind === "rest" ? !horiz && G.dy > 0 : horiz && !(G.kind === "back" && G.dx < 0);
    if (!ok) { G = null; return; }
    G.lock = true; G.el.style.transition = "none";
  }
  ev.preventDefault();
  const { kind, el, dx, dy } = G;
  if (kind === "sheet" || kind === "rest") el.style.transform = `translateY(${Math.max(0, dy)}px)`;
  else if (kind === "set") {
    const sl = el.parentElement, x = dx > 0 ? Math.min(dx, 150) : dx;
    el.style.transform = `translateX(${x}px)`;
    sl.style.setProperty("--w", `${Math.max(0, -x)}px`); sl.style.setProperty("--k", Math.min(1, -x / 96).toFixed(2));
    sl.style.setProperty("--w2", `${Math.max(0, x)}px`); sl.style.setProperty("--k2", Math.min(1, x / 80).toFixed(2));
  } else if (kind === "page") {
    const { list, i } = pager(), edge = (dx > 0 && i === 0) || (dx < 0 && i === list.length - 1), x = dx * (edge ? 0.15 : 0.5);
    el.style.transform = `translateX(${x}px)`; el.style.opacity = 1 - Math.min(0.35, Math.abs(x) / 500);
  } else if (kind === "back") { el.style.transform = `translateX(${Math.max(0, dx) * 0.8}px)`; el.style.opacity = 1 - Math.min(0.4, dx / 700); }
}, { passive: false });
function gestureEnd(cancel) {
  if (!G) return; const g = G; G = null; if (!g.lock) return;
  const { kind, el, dx, dy } = g, dt = Math.max(1, performance.now() - g.t0), vx = dx / dt, vy = dy / dt;
  const settle = (spring = true) => { el.style.transition = spring ? "transform .4s var(--spring), opacity .3s var(--ease)" : ""; el.style.transform = ""; el.style.opacity = ""; setTimeout(() => (el.style.transition = ""), 400); };
  if (kind === "sheet") { if (!cancel && (dy > 120 || (vy > 0.5 && dy > 30))) { el.style.transition = ""; closeSheet(); } else settle(); return; }
  if (kind === "rest") { el.style.transition = ""; if (!cancel && (dy > 50 || vy > 0.4)) { el.style.transform = ""; stopRest(); } else settle(); return; }
  if (kind === "set") {
    const sl = el.parentElement, i = +sl.dataset.i, j = +sl.dataset.j, e = get().active.ex[i];
    const reset = () => { settle(); ["--w", "--w2"].forEach((k) => sl.style.setProperty(k, "0px")); ["--k", "--k2"].forEach((k) => sl.style.setProperty(k, 0)); };
    if (!cancel && dx < -96 && e.sets.length > 1) {
      el.style.transition = "transform .3s var(--ease)"; el.style.transform = "translateX(-110%)"; sl.classList.add("gone"); haptic(); get().settings.swipeHint = true;
      setTimeout(() => { e.sets.splice(j, 1); save(); keepScroll(render); }, calm() ? 0 : 320);
    } else if (!cancel && dx > 80) { reset(); get().settings.swipeHint = true; logSet(i, j); }
    else { if (!cancel && dx < -96) toast("Every exercise needs at least one set"); reset(); }
    return;
  }
  if (kind === "page") {
    const { list, i, go } = pager(), to = dx < 0 ? i + 1 : i - 1;
    if (!cancel && to >= 0 && to < list.length && (Math.abs(dx) > 80 || (Math.abs(vx) > 0.45 && Math.abs(dx) > 30))) { haptic(); navDir = dx < 0 ? "next" : "prev"; go(list[to]); }
    else settle();
    return;
  }
  if (kind === "back") { if (!cancel && (dx > 90 || (vx > 0.5 && dx > 30))) { haptic(); navDir = "prev"; history.length > 1 ? history.back() : (location.hash = "today"); } else settle(); }
}
document.addEventListener("touchend", () => gestureEnd(false));
document.addEventListener("touchcancel", () => gestureEnd(true));

// hold + or − to keep counting (weights, minutes, rest time)
let holdT = null;
// It used to keep counting by itself: the stop was skipped whenever a swipe gesture was being tracked, and iOS's
// press-and-hold menu could swallow the release. Now any release, cancel, finger slide, scroll or app switch stops it,
// and a hold can never run longer than your finger is actually down.
const stopHold = () => { clearTimeout(holdT); holdT = null; holding = false; held = null; if (eatClick) setTimeout(() => (eatClick = false), 400); };
let eatClick = false; // the tap you get when lifting your finger after a hold shouldn't count one extra
document.addEventListener("click", (ev) => { if (eatClick && ev.isTrusted && ev.target.closest(".stepper, .mini-step, #rest, #logdock")) { ev.stopImmediatePropagation(); ev.preventDefault(); eatClick = false; } }, true);
let holding = false, holdY = 0;
document.addEventListener("pointerdown", (ev) => {
  const b = ev.target.closest(".stepper button, .mini-step button, #rest [data-act=rest-adj], #logdock [data-act=rest-adj]"); if (!b) return;
  const sel = `${b.closest("#logdock") ? "#logdock " : ""}[data-act="${b.dataset.act}"][data-v="${b.dataset.v}"]${b.dataset.i ? `[data-i="${b.dataset.i}"]` : ""}`;
  stopHold(); holding = true; holdY = ev.clientY; held = { el: b, sel };
  const again = (n) => { if (!holding) return; const cur = $(sel); if (!cur || n > 80) return stopHold(); cur.click(); eatClick = true; if (n % 4 === 0) haptic(); holdT = setTimeout(() => again(n + 1), n > 10 ? 60 : 110); };
  holdT = setTimeout(() => again(0), 450);
});
["pointerup", "pointercancel", "touchend", "touchcancel", "contextmenu"].forEach((t) => addEventListener(t, stopHold, { passive: true, capture: true }));
addEventListener("blur", (ev) => { if (ev.target === window) stopHold(); }); // the app losing focus, not a button
addEventListener("scroll", (ev) => { if (ev.target === document || ev.target?.classList?.contains("sheet")) stopHold(); }, { passive: true, capture: true });
addEventListener("pointermove", (ev) => { if (holding && Math.abs(ev.clientY - holdY) > 12) stopHold(); }, { passive: true });
document.addEventListener("visibilitychange", stopHold);
// no iOS copy/look-up menu on long presses of steppers
document.addEventListener("contextmenu", (ev) => { if (ev.target.closest(".stepper, .mini-step, #rest, #logdock")) ev.preventDefault(); });

// tab bar: slide your finger along it to scrub between tabs (the pill follows and lifts), tap the current tab to jump to the top
const tabsEl = $("#tabs"), indEl = tabsEl.querySelector(".ind");
let scrub = null, scrubbed = false;
// positions are worked out in the bar's own (unscaled) space, so it doesn't matter that the bar is mid-way through un-tucking
const tabLocal = (x) => { const r = tabsEl.getBoundingClientRect(); return (x - r.left) / (r.width / tabsEl.offsetWidth); };
const tabCenters = () => [...tabsEl.querySelectorAll("a")].map((a) => a.offsetLeft + a.offsetWidth / 2);
const tabAt = (lx) => { const c = tabCenters(); let k = 0; c.forEach((v, i) => { if (Math.abs(lx - v) < Math.abs(lx - c[k])) k = i; }); return k; };
// The pill is a drop of glass under your finger: it lifts when you touch, follows you 1:1, stretches with speed,
// gives a little at the ends, and springs into the tab you let go on.
function scrubFrame() {
  if (!scrub) return;
  const S = scrub; S.v *= 0.86; // speed relaxes when your finger slows down
  if (S.moved) {
    const lx = tabLocal(S.x); let cx = lx;
    if (cx < S.min) cx = S.min - Math.min(28, (S.min - cx) * 0.3);
    if (cx > S.max) cx = S.max + Math.min(28, (cx - S.max) * 0.3);
    const off = cx - S.min, sp = Math.min(1, Math.abs(S.v) * 0.9);
    indEl.style.transform = `translateX(${off.toFixed(1)}px) scale(${(1.1 + sp * 0.32).toFixed(3)}, ${(1.08 - sp * 0.12).toFixed(3)})`;
    const k = tabAt(lx);
    if (k !== S.k) { S.k = k; haptic(); tabsEl.querySelectorAll("a").forEach((a, i) => a.classList.toggle("hot", i === k)); }
  }
  S.raf = requestAnimationFrame(scrubFrame);
}
tabsEl.addEventListener("touchstart", (ev) => {
  const t = ev.touches[0], c = tabCenters();
  document.body.classList.remove("tuck");
  scrub = { x0: t.clientX, x: t.clientX, t: performance.now(), v: 0, moved: false, k: tabAt(tabLocal(t.clientX)), min: c[0], max: c[c.length - 1], col: tabsEl.querySelector("a").offsetWidth };
  tabsEl.classList.add("press");
  scrub.raf = requestAnimationFrame(scrubFrame);
}, { passive: true });
tabsEl.addEventListener("touchmove", (ev) => {
  if (!scrub) return; const x = ev.touches[0].clientX, now = performance.now();
  if (!scrub.moved && Math.abs(x - scrub.x0) < 4) return;
  ev.preventDefault();
  if (!scrub.moved) { // first glide the pill to your finger, then hand it over 1:1
    scrub.moved = true; tabsEl.classList.add("scrub", "glide"); tabsEl.classList.remove("none");
    setTimeout(() => tabsEl.classList.remove("glide"), 170);
  }
  const dt = Math.max(1, now - scrub.t); scrub.v = scrub.v * 0.5 + ((x - scrub.x) / dt) * 0.5; scrub.x = x; scrub.t = now;
}, { passive: false });
const endScrub = () => {
  if (!scrub) return; const { moved, k, col, raf } = scrub; scrub = null; cancelAnimationFrame(raf);
  tabsEl.classList.remove("press", "scrub", "glide"); tabsEl.querySelectorAll("a.hot").forEach((a) => a.classList.remove("hot"));
  if (!moved) { indEl.style.transform = ""; return; }
  // spring from where your finger left it into the chosen tab
  indEl.style.transform = `translateX(${k * col}px)`;
  setTimeout(() => (indEl.style.transform = ""), 650);
  scrubbed = true; setTimeout(() => (scrubbed = false), 400);
  if (TABS[k] !== view) location.hash = TABS[k];
};
tabsEl.addEventListener("touchend", endScrub);
tabsEl.addEventListener("touchcancel", endScrub);
tabsEl.addEventListener("click", (ev) => {
  const a = ev.target.closest("a"); if (!a) return;
  if (scrubbed) { ev.preventDefault(); return; }
  if (a.dataset.tab === view) { ev.preventDefault(); scrollTo({ top: 0, behavior: calm() ? "auto" : "smooth" }); }
  haptic();
});

// ── smart scrolling: the tab bar tucks as you scroll down and comes back when you scroll up ──
// Movement has to add up in one direction first, and iOS rubber-banding at the ends is ignored, so it doesn't flicker.
let lastY = 0, acc = 0;
addEventListener("scroll", () => {
  const y = scrollY, max = document.documentElement.scrollHeight - innerHeight;
  if (y < 0 || y > max) return;
  const d = y - lastY; lastY = y;
  acc = Math.sign(d) === Math.sign(acc) ? acc + d : d;
  if (y < 60) document.body.classList.remove("tuck");
  else if (acc > 28) document.body.classList.add("tuck");
  else if (acc < -28) document.body.classList.remove("tuck");
}, { passive: true });

// launch: the one orchestrated entrance
route();
// Launch: one quick top-to-bottom cascade (Emil: order follows reading order, and an app opened many times a day
// gets a short entrance). Each section of the screen arrives 45 ms after the one above it, in the order it's drawn,
// so nothing pops in below an empty gap. The headline still stamps up, timed to its own section. Settled in about 0.7 s.
// Revealed once the bundled font is ready (capped at 300 ms), so text doesn't change font mid-entrance.
const ENTER_MS = 1000;
Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 300))]).then(() => requestAnimationFrame(() => {
  [...$("#app").children].forEach((el, i) => { const n = Math.min(i, 9); el.style.setProperty("--n", n); el.querySelectorAll(".mast, .lifts").forEach((m) => m.style.setProperty("--d0", `${n * 45 + 120}ms`)); });
  document.body.classList.add("enter"); document.body.classList.remove("boot");
  setTimeout(() => { document.body.classList.remove("enter"); $("#app") && [...$("#app").children].forEach((el) => el.style.removeProperty("--n")); }, ENTER_MS);
}));
