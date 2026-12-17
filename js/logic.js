// Training logic: cycle phase, auto-adjusted workouts, history, coach insights.
import { get, plan, iso, parse, daysBetween, mondayOf, revision } from "./store.js";
import { readiness, loadable, nextLoadable, healthOn, acwr, hm } from "./body.js";
import { EXERCISES } from "./exercises.js";

// dumbbells you own: steps go to the next pair up, and targets snap to a pair you have
const dbs = () => [...(get().settings.dumbbells || [5, 8, 10, 20])].sort((a, b) => a - b);
const dbUp = (w) => dbs().find((d) => d > w) ?? w;
const dbSnap = (w) => dbs().filter((d) => d <= w + 0.01).pop() ?? dbs()[0];

// ── cycle ────────────────────────────────────────────
export function cycleInfo(date = iso()) {
  const P = plan(), s = get().settings;
  const wk = Math.max(0, Math.floor(daysBetween(s.cycleStart, date) / 7));
  const idx = wk % P.cycle.length;
  return { week: idx + 1, of: P.cycle.length, phase: P.cycle[idx], round: Math.floor(wk / P.cycle.length) + 1, all: P.cycle };
}
export const PHASE = {
  ramp: { label: "Ramp", note: "Easing in: 2 sets each, stop with 3 or 4 reps still in the tank" },
  build: { label: "Build", note: "Full sets, push the top of the range" },
  deload: { label: "Deload", note: "Lighter week: half the sets, same weights" },
};

// ── today ────────────────────────────────────────────
export function weekendKey(date) { const d = parse(date); const k = d.getDay() === 0 ? -1 : 0; d.setDate(d.getDate() + k); return iso(d); }
export function dayPlan(date = iso()) {
  const P = plan(); const dow = parse(date).getDay();
  const day = { ...(P.week[dow] || {}) };
  const pick = get().settings.amPick?.[date]; // a morning routine you switched to for this day
  if (pick && P.sessions[pick]) day.am = pick;
  if (day.lift === "weekend") {
    const g = get().settings.games[weekendKey(date)];
    day.weekend = true; day.games = g ?? null;
    day.lift = g == null ? null : P.weekend[g]?.session || null;
  }
  return day;
}

// ── history helpers ──────────────────────────────────
// Sorted lift sessions. Many screens ask for this several times per render, so it's rebuilt only when the data changes.
let liftsMemo = { src: null, n: -1, rev: -1, out: [] };
export const lifts = () => {
  const src = get().sessions, r = revision();
  if (liftsMemo.src !== src || liftsMemo.n !== src.length || liftsMemo.rev !== r)
    liftsMemo = { src, n: src.length, rev: r, out: src.filter((s) => s.kind === "lift").sort((a, b) => (a.date < b.date ? -1 : 1)) };
  return liftsMemo.out.slice();
};
export function lastLiftBefore(date) { const l = lifts().filter((s) => s.date < date); return l.length ? l[l.length - 1].date : null; }
export function lastGroupBefore(group, date) {
  const l = lifts().filter((s) => s.date < date && s.ex.some((e) => e.group === group && e.sets.some((x) => x.done)));
  return l.length ? l[l.length - 1].date : null;
}
export function prevSets(exId, beforeDate) {
  const l = lifts().filter((s) => s.date <= beforeDate);
  for (let i = l.length - 1; i >= 0; i--) {
    const e = l[i].ex.find((x) => x.id === exId);
    const done = e?.sets.filter((x) => x.done && (x.w > 0 || x.r > 0));
    if (done?.length) return { date: l[i].date, sets: done };
  }
  return null;
}
export const topRep = (reps) => { const m = String(reps).match(/(\d+)(?:\s*-\s*(\d+))?/); return m ? +(m[2] || m[1]) : 0; };
export const e1rm = (w, r) => (w > 0 ? w * (1 + r / 30) : r);
export const lowRep = (reps) => { const m = String(reps).match(/(\d+)/); return m ? +m[1] : 0; };
// one step heavier or lighter, in weights you can actually load: plates for bar lifts, your dumbbells, cable/machine steps
export function stepW(e, w, dir) {
  w = +w || 0;
  if (e.bar) return dir > 0 ? nextLoadable(w) : Math.max(get().settings.bar, loadable(w - 1, -1));
  if (e.db) { const d = dbs(); return dir > 0 ? (d.find((x) => x > w) ?? w) : ([...d].reverse().find((x) => x < w) ?? d[0]); }
  const inc = e.inc || plan().rules.increment || 5;
  return Math.max(0, Math.round((w + dir * inc) * 10) / 10);
}
// your usual level on a lift: the average best estimated max of the last 3 sessions before a date
export function typicalE1rm(id, before) {
  const h = exerciseHistory(id).filter((x) => x.date < before).slice(-3);
  return h.length ? h.reduce((t, x) => t + x.e1rm, 0) / h.length : 0;
}
export function exerciseHistory(id) {
  return lifts().map((s) => {
    const e = s.ex.find((x) => x.id === id); if (!e) return null;
    const done = e.sets.filter((x) => x.done && (x.w > 0 || x.r > 0)); if (!done.length) return null;
    const best = done.reduce((a, x) => (e1rm(x.w, x.r) > e1rm(a.w, a.r) ? x : a));
    return { date: s.date, best, e1rm: Math.round(e1rm(best.w, best.r)), sets: done };
  }).filter(Boolean);
}
// ── Forecasts: what your Watch numbers mean for today's lifts ──
// For every past lift day that has a readiness score, compare how strong you were (your best sets vs your usual on
// those lifts) with that morning's readiness. The slope is how much readiness moves YOUR strength. Until there are 6
// such days it leans on a cautious starting guess: each readiness point is worth 0.16% (90 ≈ +3%, 40 ≈ −5%).
const PRIOR = 0.0016;
let fxCache = { k: "", v: null };
export function readinessEffect(date = iso()) {
  const key = `${date}:${get().sessions.length}:${Object.keys(get().health).length}`;
  if (fxCache.k === key) return fxCache.v;
  const pts = [];
  for (const s of lifts().filter((q) => q.date < date).slice(-40)) {
    const r = readiness(s.date); if (!r || r.partial) continue;
    const rat = s.ex.filter((e) => e.log !== false).map((e) => { const t = typicalE1rm(e.id, s.date), h = exerciseHistory(e.id).find((x) => x.date === s.date); return t && h ? h.e1rm / t : null; }).filter((x) => x && x > 0.6 && x < 1.4);
    if (rat.length) pts.push([r.score, rat.reduce((a, b) => a + b, 0) / rat.length]);
  }
  let slope = PRIOR;
  if (pts.length >= 6) {
    const mx = pts.reduce((t, p) => t + p[0], 0) / pts.length, my = pts.reduce((t, p) => t + p[1], 0) / pts.length;
    const sxx = pts.reduce((t, p) => t + (p[0] - mx) ** 2, 0), sxy = pts.reduce((t, p) => t + (p[0] - mx) * (p[1] - my), 0);
    const b = sxx > 0 ? Math.max(0, Math.min(0.006, sxy / sxx)) : PRIOR, w = pts.length / (pts.length + 6);
    slope = w * b + (1 - w) * PRIOR;
  }
  fxCache = { k: key, v: { slope, n: pts.length, learned: pts.length >= 6 } };
  return fxCache.v;
}
// how strong you should be today vs your usual, from this morning's readiness: +0.03 = 3% stronger
export function strengthToday(date = iso()) {
  const r = readiness(date); if (!r) return null;
  const fx = readinessEffect(date);
  return { pct: fx.slope * (r.score - 70), score: r.score, ...fx };
}
// reps you should get at a weight today on set j (later sets lose a little to fatigue), from your recent bests
export function predictReps(e, w, j = 0, date = iso(), raw = false) {
  // your recent level: the last session counts most, the two before it keep one great or bad day from dominating
  const h = exerciseHistory(e.id).filter((x) => x.date < date).slice(-3);
  const typ = h.length ? 0.6 * h[h.length - 1].e1rm + 0.4 * (h.reduce((t, x) => t + x.e1rm, 0) / h.length) : e.typ; w = +w;
  if (!typ || !w || e.log === false) return null;
  const st = strengthToday(date), est = typ * (1 + (st?.pct || 0));
  // raw = the formula alone (what gets saved with each set so Rep can grade itself); otherwise add what it has learned about this lift
  const r = 30 * (est / w - 1) - j * 0.45 + (raw ? 0 : predBias(e.id, date).bias);
  return r < 1 ? 0 : Math.min(30, Math.round(r));
}
// ── Rep grades its own predictions ───────────────────
// Every logged set keeps the raw prediction it was given (s.pred). Comparing that to the reps you actually did shows
// how far off the formula runs for each lift. Sets where the default was capped at the top of the range are left out
// (logging the cap says nothing about how many you had in you).
function graded(id, before) {
  const out = [];
  for (const s of lifts()) {
    if (before && s.date >= before) continue;
    for (const e of s.ex) {
      if (id && e.id !== id) continue;
      const top = topRep(e.reps);
      for (const x of e.sets || []) if (x.done && x.pred != null && x.r > 0 && !(top && x.pred > top && x.r === top)) out.push({ date: s.date, id: e.id, err: x.r - x.pred });
    }
  }
  return out;
}
// How many reps the formula usually misses by on this lift, trusted more as sets pile up (half-trusted at 4 sets).
export function predBias(id, date = iso()) {
  const g = graded(id, date).slice(-12);
  if (!g.length) return { bias: 0, n: 0 };
  const m = g.reduce((t, x) => t + x.err, 0) / g.length;
  return { bias: Math.max(-4, Math.min(4, m * (g.length / (g.length + 4)))), n: g.length };
}
// How good the predictions are, and whether they're getting better: share within one rep, recent vs earlier.
export function predictionStats(date = iso()) {
  // one pass in date order: each set is graded against the correction learned from that lift's earlier days only
  const g = graded(null).filter((x) => x.date <= date), past = new Map(), pts = [];
  let day = null, pending = [];
  const flush = () => { for (const x of pending) { const a = past.get(x.id) || []; a.push(x.err); if (a.length > 12) a.shift(); past.set(x.id, a); } pending = []; };
  for (const x of g) {
    if (x.date !== day) { flush(); day = x.date; }
    const a = past.get(x.id) || [], m = a.length ? a.reduce((t, v) => t + v, 0) / a.length : 0;
    const bias = Math.max(-4, Math.min(4, m * (a.length / (a.length + 4))));
    pts.push(Math.abs(x.err - bias)); pending.push(x);
  }
  if (pts.length < 8) return { n: pts.length, ready: false };
  const share = (a) => Math.round((a.filter((v) => v <= 1).length / a.length) * 100);
  const half = Math.floor(pts.length / 2), early = pts.slice(0, half), late = pts.slice(half);
  return { n: pts.length, ready: true, within1: share(pts), recent: share(late), earlier: share(early), mae: +(pts.reduce((t, v) => t + v, 0) / pts.length).toFixed(1) };
}
export function loggedExercises() {
  const m = new Map();
  for (const s of lifts()) for (const e of s.ex) if (e.log !== false && e.sets.some((x) => x.done && x.w > 0)) m.set(e.id, e.name);
  return [...m].map(([id, name]) => ({ id, name }));
}

// ── build a workout with every auto-adjustment ───────
export function buildWorkout(key, { date = iso(), level = 0, areas = [], full = true, ready = null } = {}) {
  const P = plan(), R = P.rules, S = P.sessions[key];
  if (!S) return null;
  const notes = [];
  const cyc = cycleInfo(date);
  const isLift = S.kind === "lift" && key !== "minimum";
  let factor = 1;

  const gap = lastLiftBefore(date) ? daysBetween(lastLiftBefore(date), date) : null;
  let restart = null;
  if (isLift && gap != null && gap >= R.restartDays) {
    restart = gap < 14 ? { mult: 0.5, rir: "3", f: 0.9, txt: "~10% lighter" } : { cap: 2, rir: "3-4", f: 0.82, txt: "15-20% lighter" };
    factor = restart.f;
    notes.push({ tone: "watch", t: `Back after ${gap} days`, d: `Restart ramp: fewer sets, ${restart.txt}. It should feel too easy.` });
  }
  if (isLift && cyc.phase !== "build") notes.push({ tone: "info", t: `${PHASE[cyc.phase].label} week ${cyc.week}`, d: PHASE[cyc.phase].note });
  const legGap = lastGroupBefore("legs", date);
  const legsStale = isLift && !restart && legGap && daysBetween(legGap, date) >= 7;
  if (legsStale && S.ex.some((e) => e.group === "legs")) notes.push({ tone: "watch", t: "Legs haven't trained in a week", d: "One fewer set on leg lifts to keep soreness down." });
  const sore = level > R.soreGreen && level <= R.soreYellow;
  const drained = isLift && ready != null && ready < 50 && !sore;
  if (drained) notes.push({ tone: "warn", t: `Recovery ${ready}`, d: "Your body's behind on recovery. Half sets, 3-4 reps in reserve, no PR attempts." });
  if (sore) notes.push({ tone: "watch", t: `Soreness ${level}/10`, d: areas.length ? `Half sets on ${areas.join(" + ")}, 3-4 reps in reserve.` : "Half sets everywhere, 3-4 reps in reserve." });

  const ex = S.ex.filter((e) => full || !e.full).map((e0) => {
    const e = { ...e0 };
    let sets = e.sets || 0, rir = e.rir || "";
    if (S.kind === "lift" && sets) {
      if (isLift && cyc.phase === "ramp") { sets = Math.min(sets, 2); rir = "3-4"; }
      if (isLift && cyc.phase === "deload") sets = Math.ceil(sets / 2);
      if (restart?.mult) { sets = Math.ceil(sets * restart.mult); rir = restart.rir; }
      if (restart?.cap) { sets = Math.min(sets, restart.cap); rir = restart.rir; }
      if (legsStale && e.group === "legs") sets -= 1;
      if (sore && (!areas.length || areas.includes(e.group))) { sets = Math.ceil(sets / 2); rir = "3-4"; }
      if (drained) { sets = Math.ceil(sets / 2); rir = "3-4"; }
      sets = Math.max(1, sets);
    }
    const prev = e.log ? prevSets(e.id, iso(new Date(parse(date) - 864e5))) : null;
    let target = null, why = "";
    if (prev) {
      const topW = Math.max(...prev.sets.map((x) => x.w));
      const hit = prev.sets.every((x) => x.r >= topRep(e.reps));
      const step = (w) => (e.bar ? nextLoadable(w) : e.db ? dbUp(w) : w + (e.inc || R.increment));
      // effort you tapped after each set: easy / solid / hard / max
      const eff = prev.sets.map((x) => x.rpe).filter(Boolean), allEasy = eff.length && eff.every((x) => x === "easy"), wentMax = eff.includes("max");
      const fine = factor === 1 && !drained;
      let up = step(topW);
      if (hit && allEasy) up = step(up);
      if (fine && hit && wentMax) { target = topW; why = "You hit your reps but one set went all-out, so hold this weight until it feels solid."; }
      else if (fine && hit) { target = up; why = allEasy ? `You hit the top of the range and it felt easy, so go up ${up - topW} lb.` : `You hit the top of the range last time, so go up ${up - topW} lb.`; }
      else if (fine && allEasy && eff.length >= prev.sets.length) { target = step(topW); why = `Every set felt easy last time, so go up ${target - topW} lb.`; }
      else { target = topW; const lo = prev.sets.filter((x) => x.r < topRep(e.reps)).length; why = fine && topRep(e.reps) ? (wentMax ? "A set went all-out last time, so hold this weight until it feels solid." : `Same weight this week: get ${lo > 1 ? "every set" : "the last set"} to ${topRep(e.reps)} reps and it goes up next time.`) : ""; }
      if (factor < 1 && topW) { target = e.bar ? loadable(topW * factor, -1) : e.db ? dbSnap(topW * factor) : Math.round((topW * factor) / 5) * 5; why = `New cycle, so restart about ${Math.round((1 - factor) * 100)}% lighter and build back up.`; }
      if (e.db && target) target = dbSnap(target);
    }
    const rows = Array.from({ length: S.kind === "lift" ? sets : 0 }, (_, i) => ({
      w: target ?? "", r: "", done: false, ghost: prev?.sets[i] ? `${prev.sets[i].w || "BW"}×${prev.sets[i].r}` : "",
    }));
    return { ...e, sets: rows, planned: e.sets, rir, prev, target, why, typ: e.log ? typicalE1rm(e.id, date) : 0, done: false };
  });
  return { key, kind: S.kind, title: S.title, sub: S.sub, tip: S.tip, notes, ex: applyTweaks(ex, date, notes), phase: cyc.phase };
}
// changes Atlas made to a day's workout (you approved them in the Atlas chat)
const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");
export function findExercise(q) {
  const n = norm(q); if (!n) return null;
  const hit = Object.entries(EXERCISES).find(([id, x]) => id === q || norm(x.name) === n) || Object.entries(EXERCISES).find(([, x]) => norm(x.name).includes(n) || n.includes(norm(x.name)));
  return hit ? { id: hit[0], ...hit[1] } : null;
}
function applyTweaks(ex, date, notes) {
  const T = (get().tweaks || {})[date]; if (!T?.length) return ex;
  let out = ex.map((e) => ({ ...e }));
  for (const t of T) {
    const i = out.findIndex((e) => e.id === t.ex || norm(e.name) === norm(t.ex) || norm(e.name).includes(norm(t.ex)));
    if (i < 0) continue;
    const e = out[i];
    if (t.drop) { out.splice(i, 1); continue; }
    if (t.swap) { const lib = findExercise(t.swap); Object.assign(e, { id: lib?.id || norm(t.swap), name: lib?.name || t.swap, muscles: lib?.muscles || e.muscles, bar: !!lib?.bar, db: !!lib?.db, prev: null, typ: 0, target: null }); e.sets = e.sets.map((r) => ({ ...r, w: "", ghost: "" })); }
    if (t.sets) { const n = Math.max(1, Math.min(8, +t.sets)); e.sets = Array.from({ length: n }, (_, k) => e.sets[k] || { ...e.sets[0], done: false }); }
    if (t.weight) { e.target = +t.weight; e.sets = e.sets.map((r) => ({ ...r, w: +t.weight })); }
    e.why = t.why ? `Atlas: ${t.why}` : e.why;
  }
  notes.push({ tone: "info", t: "Atlas adjusted today's workout", d: T.map((t) => t.why).filter(Boolean).join(" ") || "Changes you approved in the Atlas chat." });
  return out;
}

// ── soreness decision ────────────────────────────────
export function soreVerdict(level) {
  const R = plan().rules;
  if (level <= R.soreGreen) return { tone: "good", t: "Train as planned", d: "Normal soreness eases once you warm up." };
  if (level <= R.soreYellow) return { tone: "watch", t: "Train smart", d: "Sore muscles get half the sets. Or do the 20 min minimum session." };
  return { tone: "warn", t: "Skip lifting today", d: "10-20 min easy walk or bike + mobility. Check in again tomorrow." };
}

// ── stats ────────────────────────────────────────────
export function weekCount(date = iso()) { const m = iso(mondayOf(parse(date))); return lifts().filter((s) => s.date >= m && s.date <= date).length; }
export function plannedLiftsPerWeek() { const w = plan().week; return Object.values(w).filter((d) => d.lift && d.lift !== "weekend").length; }
// A week counts toward the streak once it has this many lifts.
export const STREAK_NEED = 2;
export function streak(date = iso()) {
  const need = STREAK_NEED; let n = 0; let m = mondayOf(parse(date));
  const inWeek = (mon) => { const a = iso(mon); const e = new Date(mon); e.setDate(e.getDate() + 6); const b = iso(e); return lifts().filter((s) => s.date >= a && s.date <= b).length; };
  if (inWeek(m) >= need) n++;
  for (;;) { m = new Date(m); m.setDate(m.getDate() - 7); if (inWeek(m) >= need) n++; else break; if (n > 200) break; }
  return n;
}
export function setsByGroup(days = 7, date = iso()) {
  const from = iso(new Date(parse(date) - (days - 1) * 864e5)); const out = { legs: 0, upper: 0, core: 0 };
  for (const s of lifts()) if (s.date >= from && s.date <= date) for (const e of s.ex) if (out[e.group] != null) out[e.group] += e.sets.filter((x) => x.done).length;
  return out;
}

// ── coach ────────────────────────────────────────────
export function insights(date = iso()) {
  const P = plan(), R = P.rules, out = [];
  const L = lifts();
  const ck = get().checkins.slice(-30);
  if (!L.length) {
    out.push({ tone: "info", t: "Log a few workouts", d: "The coach looks for PRs, stalls, soreness trends and gaps once you have 2-3 sessions." });
  }
  // gap / restart
  const last = L.length ? L[L.length - 1].date : null;
  if (last) {
    const g = daysBetween(last, date);
    if (g >= R.restartDays) out.push({ tone: "warn", t: `${g} days since your last lift`, d: "Your next session will auto-ramp down. Keep it easy so the following one doesn't wreck you." });
    else if (g >= 4) out.push({ tone: "watch", t: `${g} days since your last lift`, d: "Get one in soon. Even the 20 min minimum session keeps your soreness protection." });
  }
  // legs frequency
  const lg = lastGroupBefore("legs", iso(new Date(parse(date).getTime() + 864e5)));
  if (L.length && (!lg || daysBetween(lg, date) >= R.legGapDays)) out.push({ tone: "watch", t: "Legs are overdue", d: lg ? `Last leg session was ${daysBetween(lg, date)} days ago. Never go below one leg day a week.` : "No leg session logged yet. One a week keeps strength and speed." });
  // red flags
  const flagged = ck.filter((c) => c.flags?.length && daysBetween(c.date, date) <= 14);
  if (flagged.length) out.push({ tone: "warn", t: "Red flag reported recently", d: `${flagged[flagged.length - 1].flags[0]}. Tell your PT before your next leg session.` });
  // soreness trend
  const recent = ck.filter((c) => daysBetween(c.date, date) <= 10);
  if (recent.length >= 3) {
    const avg = recent.reduce((a, c) => a + c.level, 0) / recent.length;
    if (avg >= 5) out.push({ tone: "warn", t: `Soreness averaging ${avg.toFixed(1)}/10`, d: "Too high to grow well. Drop a set per lift this week, sleep 8+ hours, and stay consistent rather than going harder." });
    else if (avg <= 3) out.push({ tone: "good", t: `Soreness averaging ${avg.toFixed(1)}/10`, d: "Your body has adapted. If sessions feel easy, add a set to one exercise per muscle." });
  }
  // PRs, ready-to-progress, stalls
  const prs = [];
  for (const { id, name } of loggedExercises()) {
    const h = exerciseHistory(id); if (h.length < 2) continue;
    const lastH = h[h.length - 1], prior = Math.max(...h.slice(0, -1).map((x) => x.e1rm));
    if (lastH.e1rm > prior && daysBetween(lastH.date, date) <= 14) prs.push({ name, gain: lastH.e1rm - prior, txt: `${name} ${lastH.best.w}×${lastH.best.r}` });
    if (h.length >= 4) {
      const l4 = h.slice(-4).map((x) => x.e1rm);
      if (Math.max(...l4.slice(1)) <= l4[0] && daysBetween(lastH.date, date) <= 21) out.push({ tone: "watch", t: `${name} has stalled`, d: "No progress in 4 sessions. Try 2 more reps per set before adding weight, or swap the variation for a cycle." });
    }
  }
  if (prs.length) { prs.sort((a, b) => b.gain - a.gain); out.push({ tone: "good", t: prs.length === 1 ? `New PR: ${prs[0].name}` : `${prs.length} PRs in the last 2 weeks`, d: `${prs.slice(0, 3).map((p) => p.txt).join(", ")}${prs.length > 3 ? `, and ${prs.length - 3} more` : ""}. The plan is working.` }); }
  // weekly volume
  if (L.length >= 2) {
    const v = setsByGroup(7, date);
    for (const g of ["legs", "upper"]) {
      const [lo, hi] = R.weeklySetTarget[g];
      if (v[g] > hi) out.push({ tone: "watch", t: `${cap(g)}: ${v[g]} sets in 7 days`, d: `Above ${hi}. With soccer on top, more sets mostly means more soreness.` });
      else if (v[g] < lo && weekCount(date) >= 2) out.push({ tone: "info", t: `${cap(g)}: ${v[g]} sets in 7 days`, d: `Target is ${lo}-${hi}. Build up slowly: add 1 set every 2 weeks if soreness stays ≤3.` });
    }
  }
  // body: sleep, HRV, load, fuel
  const P2 = plan(), days7 = Array.from({ length: 7 }, (_, i) => healthOn(iso(new Date(parse(date) - i * 864e5)))).filter(Boolean);
  const sl = days7.filter((h) => h.sleep).map((h) => h.sleep / 60);
  if (sl.length >= 3) { const a = sl.reduce((x, y) => x + y, 0) / sl.length; if (a < P2.rules.sleepTarget - 0.5) out.push({ tone: "watch", t: `Sleep averaging ${a.toFixed(1)} h`, d: `Target is ${P2.rules.sleepTarget}. Sleep is when the muscle actually gets built, and short sleep makes soreness worse. Lights out 30 min earlier.` }); else out.push({ tone: "good", t: `Sleep averaging ${a.toFixed(1)} h`, d: "Right where growth happens. Keep the bedtime." }); }
  const hv = days7.slice(0, 3).filter((h) => h.hrv).map((h) => h.hrv);
  const r0 = readiness(date);
  if (r0 && r0.key === "low") out.push({ tone: "warn", t: `Recovery ${r0.score} today`, d: "Swap to the minimum session or recovery. One easy day now beats three sore ones." });
  const ac = acwr(date);
  if (ac && ac.ratio > 1.5) out.push({ tone: "warn", t: "Load spike", d: `This week's load is ${ac.ratio.toFixed(1)}× your 4-week average. Spikes like this are when soft-tissue injuries happen. Trim sets until it settles.` });
  else if (ac && ac.ratio < 0.7 && ac.chronic > 600) out.push({ tone: "info", t: "Light week", d: "Load is well below your normal. Good for a deload, but don't let it become a long break." });
  const pr = days7.filter((h) => h.protein).map((h) => h.protein);
  if (pr.length >= 3) { const a = Math.round(pr.reduce((x, y) => x + y, 0) / pr.length), [lo] = P2.rules.protein; out.push(a < lo ? { tone: "watch", t: `Protein averaging ${a} g`, d: `Aim for ${P2.rules.protein.join("-")} g. Add a shake or Greek yogurt after lifting.` } : { tone: "good", t: `Protein averaging ${a} g`, d: "Enough to grow on." }); }
  // bodyweight trend (goal: slow lean gain)
  const W = [...(get().weights || [])].sort((a, b) => (a.date < b.date ? -1 : 1));
  if (W.length >= 4 && daysBetween(W[0].date, W[W.length - 1].date) >= 14) {
    const span = daysBetween(W[0].date, W[W.length - 1].date) / 7, first = W.slice(0, 3).reduce((a, x) => a + x.lb, 0) / Math.min(3, W.length), last = W.slice(-3).reduce((a, x) => a + x.lb, 0) / Math.min(3, W.length);
    const rate = (last - first) / span;
    if (rate < 0.2) out.push({ tone: "watch", t: `Weight is flat (${rate >= 0 ? "+" : ""}${rate.toFixed(1)} lb a week)`, d: "To add size you need a small surplus. Try roughly 150 more calories a day for two weeks and see what moves." });
    else if (rate > 1) out.push({ tone: "watch", t: `Gaining ${rate.toFixed(1)} lb a week`, d: "That's quicker than muscle can be built, so some of it is fat. Aim for about half a pound a week." });
    else out.push({ tone: "good", t: `Gaining ${rate.toFixed(1)} lb a week`, d: "A steady, lean pace. Keep it here." });
  }
  // calendar: games and practices synced from your schedule
  const evs = (get().schedule || []).map((e) => ({ ...e, d: iso(new Date(e.start)) }));
  const tmr = iso(new Date(parse(date).getTime() + 864e5));
  const gT = evs.filter((e) => e.kind === "game" && e.d === date).length, gN = evs.filter((e) => e.kind === "game" && e.d === tmr).length;
  if (gT) out.push({ tone: "info", t: `${gT} game${gT > 1 ? "s" : ""} today`, d: "No lifting for your legs today. Eat carbs, hydrate, and do the recovery routine tonight." });
  else if (gN) out.push({ tone: "info", t: `${gN} game${gN > 1 ? "s" : ""} tomorrow`, d: "Keep today's lifting upper-body or light, skip PR attempts, and get to bed early." });
  // consistency
  const st = streak(date);
  if (st >= 2) out.push({ tone: "good", t: `${st}-week streak`, d: "Consistency is the #1 soreness fix. Keep it going." });
  // cycle
  const c = cycleInfo(date);
  if (c.phase === "deload") out.push({ tone: "info", t: "Deload week", d: "Half the sets, same weights. You'll come back stronger next week." });
  if (c.phase === "ramp" && c.week === 1 && c.round > 1) out.push({ tone: "info", t: `Cycle ${c.round} starts`, d: "Start a little heavier than last cycle's week 1." });
  const order = { warn: 0, watch: 1, good: 2, info: 3 };
  return out.sort((a, b) => order[a.tone] - order[b.tone]);
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);

// ── Ask Claude ───────────────────────────────────────
export function claudePrompt(question, date = iso()) {
  const P = plan(), c = cycleInfo(date);
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const week = [1, 2, 3, 4, 5, 6, 0].map((d) => { const w = P.week[d]; const lift = w.lift === "weekend" ? "weekend rule (0 games: D, 1+: recovery)" : w.lift ? P.sessions[w.lift].title : "no lift"; return `${days[d]}: AM ${P.sessions[w.am]?.title || "-"}, PM ${lift}, night ${w.night}`; }).join("\n");
  const liftsTxt = ["A", "B", "C", "D"].filter((k) => P.sessions[k]).map((k) => `${P.sessions[k].title}: ${P.sessions[k].ex.map((e) => `${e.name} ${e.sets}x${e.reps}`).join(", ")}`).join("\n");
  const from = iso(new Date(parse(date) - 27 * 864e5));
  const log = lifts().filter((s) => s.date >= from).map((s) => `${s.date} ${s.title}${s.soreness != null ? ` (sore ${s.soreness}/10)` : ""}: ` + s.ex.filter((e) => e.sets.some((x) => x.done)).map((e) => `${e.name} ${e.sets.filter((x) => x.done).map((x) => (e.log === false ? "✓" : `${x.w || "BW"}x${x.r}`)).join(",")}`).join("; ")).join("\n") || "No lifts logged in the last 4 weeks.";
  const ck = get().checkins.filter((x) => x.date >= from).map((x) => `${x.date}: ${x.level}/10${x.areas?.length ? " " + x.areas.join("+") : ""}${x.flags?.length ? " FLAG: " + x.flags.join(", ") : ""}`).join("\n") || "none";
  const ins = insights(date).map((i) => `- ${i.t}: ${i.d}`).join("\n") || "none";
  const hl = Array.from({ length: 7 }, (_, i) => iso(new Date(parse(date) - i * 864e5))).map((d) => { const h = healthOn(d); if (!h) return null; return `${d}: ${[h.sleep && `sleep ${hm(h.sleep)}`, h.hrv && `HRV ${Math.round(h.hrv)}`, h.rhr && `RHR ${Math.round(h.rhr)}`, h.kcal && `${Math.round(h.kcal)} kcal`, h.protein && `${Math.round(h.protein)} g protein`].filter(Boolean).join(", ")}`; }).filter(Boolean).join("\n") || "no Apple Health data yet";
  const ld = get().loads.filter((l) => l.date >= from).map((l) => `${l.date} ${l.kind} ${l.min} min @ effort ${l.rpe}/10`).join("\n") || "none logged";
  const rd = readiness(date);
  return `You're Atlas, my calm, practical strength coach. Explain the why briefly, use short bullets. Respect the injuries and PT rules in About me, and flag anything my physical therapist should hear about.

ABOUT ME
${get().settings.about || P.about || "(not filled in)"}

MY WEEK
${week}

LIFTS
${liftsTxt}

CYCLE: week ${c.week} of ${c.of} (${c.phase}), round ${c.round}

LAST 4 WEEKS OF LIFTS
${log}

SORENESS CHECK-INS
${ck}

APPLE HEALTH, LAST 7 DAYS
${hl}

SOCCER / PRACTICE LOAD
${ld}

READINESS TODAY: ${rd ? `${rd.score}/100 (${rd.t})` : "not enough data"}

WHAT ATLAS (MY APP'S COACH) NOTICED
${ins}

MY QUESTION
${question}`;
}
