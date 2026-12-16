// What Atlas learns about you. Everything here is computed on the phone from your own history: how each lift
// responds (rep ranges, weight jumps, effort, fatigue across sets), which health numbers actually move your lifting
// (sleep, HRV, resting HR, food, steps, practice load, soreness), your bodyweight vs strength, when you tend to skip,
// and how Atlas's own advice turned out. The summary rides along with your normal sync (`learn` in the synced data),
// so Atlas on your computer reads it with no new tables. Nothing here changes a workout: Atlas only suggests, you Apply.
import { get, plan, iso, parse, daysBetween, revision } from "./store.js";
import { lifts, exerciseHistory, loggedExercises, typicalE1rm, topRep, lowRep, predBias, predictionStats, dayPlan, streak } from "./logic.js";
import { readiness, healthOn, loadOn } from "./body.js";

const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const addDays = (d, n) => { const x = parse(d); x.setDate(x.getDate() + n); return iso(x); };
const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const DOW = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
// least-squares slope of y over x
function slope(pts) {
  if (pts.length < 2) return null;
  const mx = avg(pts.map((p) => p[0])), my = avg(pts.map((p) => p[1]));
  const sxx = pts.reduce((t, p) => t + (p[0] - mx) ** 2, 0);
  return sxx > 0 ? pts.reduce((t, p) => t + (p[0] - mx) * (p[1] - my), 0) / sxx : null;
}
function pearson(pts) {
  if (pts.length < 3) return null;
  const mx = avg(pts.map((p) => p[0])), my = avg(pts.map((p) => p[1]));
  const sxx = pts.reduce((t, p) => t + (p[0] - mx) ** 2, 0), syy = pts.reduce((t, p) => t + (p[1] - my) ** 2, 0);
  return sxx > 0 && syy > 0 ? pts.reduce((t, p) => t + (p[0] - mx) * (p[1] - my), 0) / Math.sqrt(sxx * syy) : null;
}
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };

// ── Each lift: how it responds ───────────────────────
// For one exercise, from every logged session up to `date`: estimated-max trend, how often you clear the top of the
// rep range, which weight jumps held up the next time, how many reps fall off from first to last set, how hard the
// sets felt, and how far Rep's rep predictions miss on it.
export function liftProfile(id, name, date = iso()) {
  const h = exerciseHistory(id).filter((x) => x.date <= date);
  if (h.length < 2) return null;
  const sess = lifts().filter((s) => s.date <= date).map((s) => ({ date: s.date, e: s.ex.find((x) => x.id === id) })).filter((x) => x.e && x.e.sets.some((q) => q.done && (q.w > 0 || q.r > 0)));
  const range = sess[sess.length - 1].e.reps, top = topRep(range), lo = lowRep(range);
  const done = (e) => e.sets.filter((q) => q.done && (q.w > 0 || q.r > 0));
  const last8 = sess.slice(-8);
  // top of the range on every set
  const topHit = top ? last8.filter((x) => done(x.e).every((q) => q.r >= top)).length : null;
  // weight jumps: the session after the weight went up, did every set still land inside the range?
  let tried = 0, held = 0; const stuck = [];
  for (let i = 1; i < sess.length; i++) {
    const a = Math.max(...done(sess[i - 1].e).map((q) => q.w)), b = Math.max(...done(sess[i].e).map((q) => q.w));
    if (!(b > a) || !a) continue;
    tried++;
    const at = done(sess[i].e).filter((q) => q.w === b);
    if (lo && at.length && at.every((q) => q.r >= lo)) held++; else stuck.push(`${a}→${b}`);
  }
  // reps lost from first to last set at the same weight (fatigue across sets)
  const drops = last8.map((x) => { const s = done(x.e), w = s[0]?.w; const same = s.filter((q) => q.w === w); return same.length >= 2 ? same[0].r - same[same.length - 1].r : null; }).filter((v) => v != null);
  // effort tags from the last 6 sessions
  const eff = { easy: 0, solid: 0, hard: 0, max: 0 };
  for (const x of sess.slice(-6)) for (const q of done(x.e)) if (eff[q.rpe] != null) eff[q.rpe]++;
  const rated = eff.easy + eff.solid + eff.hard + eff.max;
  // trend: estimated max per week over the last 12 weeks, as a share of where you are
  const cut12 = addDays(date, -84), cut4 = addDays(date, -28);
  const pts = h.filter((x) => x.date >= cut12).map((x) => [daysBetween(cut12, x.date) / 7, x.e1rm]);
  const now = h[h.length - 1].e1rm, wk = slope(pts);
  const inWin = (cut) => { const w = h.filter((x) => x.date >= cut); return w.length > 1 ? w[w.length - 1].e1rm - w[0].e1rm : null; };
  const bestI = h.reduce((b, x, i) => (x.e1rm >= h[b].e1rm ? i : b), 0);
  const pb = predBias(id, addDays(date, 1));
  const lastS = done(sess[sess.length - 1].e);
  return {
    n: name, id, range, sessions: h.length, since: h[0].date,
    last: `${sess[sess.length - 1].date}: ${lastS.map((q) => (q.w ? `${q.w}×${q.r}` : `${q.r}`)).join(", ")}`,
    e1rm: now, ch4: inWin(cut4), ch12: inWin(cut12), perWeekPct: wk != null && now ? r1((wk / now) * 100) : null,
    best: { e1rm: h[bestI].e1rm, date: h[bestI].date, sessionsSince: h.length - 1 - bestI, daysSince: daysBetween(h[bestI].date, date) },
    topHit: top ? `${topHit}/${last8.length}` : null,
    jumps: tried ? { tried, held, stuck: stuck.slice(-3) } : null,
    dropoff: drops.length ? r1(avg(drops)) : null,
    effort: rated ? { ...eff, rated } : null,
    predMiss: pb.n ? { reps: r1(pb.bias), sets: pb.n } : null,
    stalled: h.length >= 4 && h.length - 1 - bestI >= 3 && daysBetween(h[bestI].date, date) >= 21,
  };
}

// ── What moves your lifting ──────────────────────────
// Every past lift day gets a performance score: your best estimated max on each lift that day vs your usual on it
// (1.00 = a normal day, 1.04 = 4% stronger). Each health and life factor is then split at its middle value and the
// two halves compared. With fewer than 8 lift days that have the number, the factor isn't reported.
const FACTORS = [
  { k: "sleep", short: "Sleep", label: "Sleep the night before", unit: "h", fmt: (v) => r1(v / 60), get: (d) => healthOn(d)?.sleep },
  { k: "hrv", short: "HRV", label: "HRV vs your normal", unit: "%", fmt: (v) => Math.round(v), get: (d) => pctVsNormal("hrv", d) },
  { k: "rhr", short: "Resting HR", label: "Resting HR vs your normal", unit: "bpm", fmt: (v) => r1(v), get: (d) => diffVsNormal("rhr", d) },
  { k: "readiness", short: "Recovery", label: "Recovery score", unit: "", fmt: (v) => Math.round(v), get: (d) => readiness(d)?.score },
  { k: "protein", short: "Protein", label: "Protein, 3 days before", unit: "g/day", fmt: (v) => Math.round(v), get: (d) => mean3(d, "protein") },
  { k: "kcal", short: "Calories", label: "Calories eaten, 3 days before", unit: "kcal/day", fmt: (v) => Math.round(v), get: (d) => mean3(d, "kcal") },
  { k: "steps", short: "Steps", label: "Steps the day before", unit: "", fmt: (v) => Math.round(v), get: (d) => healthOn(addDays(d, -1))?.steps },
  { k: "load48", short: "Recent load", label: "Training load, 2 days before", unit: "", fmt: (v) => Math.round(v), get: (d) => loadOn(addDays(d, -1)) + loadOn(addDays(d, -2)) },
  { k: "sore", short: "Soreness", label: "Soreness that morning", unit: "/10", fmt: (v) => r1(v), get: (d) => get().checkins.filter((c) => c.date === d).pop()?.level },
  { k: "gap", short: "Rest between lifts", label: "Days since the last lift", unit: "d", fmt: (v) => Math.round(v), get: (d, prev) => (prev ? daysBetween(prev, d) : null) },
  { k: "hour", short: "Start time", label: "Time you started", unit: "h", fmt: (v) => Math.round(v), get: (d, prev, s) => (s.startedAt ? new Date(s.startedAt).getHours() + new Date(s.startedAt).getMinutes() / 60 : null) },
];
function healthWindow(key, d, days = 21) { const v = []; for (let i = 1; i <= days; i++) { const x = healthOn(addDays(d, -i))?.[key]; if (x != null) v.push(+x); } return v.length >= 5 ? avg(v) : null; }
function pctVsNormal(key, d) { const x = healthOn(d)?.[key], b = healthWindow(key, d); return x != null && b ? ((x - b) / b) * 100 : null; }
function diffVsNormal(key, d) { const x = healthOn(d)?.[key], b = healthWindow(key, d); return x != null && b ? x - b : null; }
function mean3(d, key) { const v = [1, 2, 3].map((i) => healthOn(addDays(d, -i))?.[key]).filter((x) => x != null && x > 0); return v.length >= 2 ? avg(v) : null; }

export function liftDays(date = iso(), days = 180) {
  const from = addDays(date, -days), L = lifts().filter((s) => s.date <= date);
  const out = [];
  L.forEach((s, i) => {
    if (s.date < from) return;
    const rat = s.ex.filter((e) => e.log !== false).map((e) => { const t = typicalE1rm(e.id, s.date), h = exerciseHistory(e.id).find((x) => x.date === s.date); return t && h ? h.e1rm / t : null; }).filter((x) => x && x > 0.6 && x < 1.4);
    if (!rat.length) return;
    const prev = i ? L[i - 1].date : null, row = { date: s.date, perf: avg(rat) };
    for (const f of FACTORS) { const v = f.get(s.date, prev, s); if (v != null && Number.isFinite(+v)) row[f.k] = +v; }
    out.push(row);
  });
  return out;
}
// "your HRV is above your normal", "steps the day before are above 8200": the condition in plain words
export function linkPhrase(link) {
  const u = link.unit, n = `${link.split}${!u || ["%", "h", "/10"].includes(u) ? "" : " "}${u}`;
  if (link.k === "hrv" || link.k === "rhr") {
    const v = +link.split, by = `${Math.abs(v)}${u === "%" ? "%" : " bpm"}`, name = link.k === "hrv" ? "HRV" : "resting HR";
    return `your ${name} is ${Math.abs(v) < 3 ? "above" : v > 0 ? `more than ${by} above` : `no more than ${by} below`} your normal`;
  }
  return `${link.label[0].toLowerCase()}${link.label.slice(1)} is above ${n}`;
}
export function healthLinks(date = iso()) {
  const rows = liftDays(date), out = [];
  for (const f of FACTORS) {
    const pts = rows.filter((r) => r[f.k] != null).map((r) => [r[f.k], r.perf]);
    if (pts.length < 8) continue;
    const m = median(pts.map((p) => p[0])), hi = pts.filter((p) => p[0] > m), lo = pts.filter((p) => p[0] <= m);
    if (hi.length < 3 || lo.length < 3) continue;
    const diff = (avg(hi.map((p) => p[1])) - avg(lo.map((p) => p[1]))) * 100, r = pearson(pts);
    out.push({ k: f.k, short: f.short, label: f.label, unit: f.unit, split: f.fmt(m), days: pts.length, diffPct: r1(diff), r: Math.round(r * 100) / 100,
      strength: pts.length >= 12 && Math.abs(r) >= 0.3 && Math.abs(diff) >= 1.5 ? "clear" : Math.abs(diff) >= 1 ? "hint" : "none" });
  }
  return out.sort((a, b) => Math.abs(b.diffPct) - Math.abs(a.diffPct));
}

// ── Body, fuel, sleep, consistency ───────────────────
function bodyweight(date) {
  const W = [...(get().weights || [])].filter((w) => w.date <= date).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!W.length) return null;
  const rate = (days) => { const c = addDays(date, -days), p = W.filter((w) => w.date >= c).map((w) => [daysBetween(c, w.date) / 7, w.lb]); return p.length >= 3 ? r1(slope(p)) : null; };
  return { now: W[W.length - 1].lb, at: W[W.length - 1].date, perWeek4: rate(28), perWeek12: rate(84), entries: W.length };
}
function fuel(date) {
  const P = plan(), days = Array.from({ length: 14 }, (_, i) => healthOn(addDays(date, -i - 1))).filter(Boolean);
  const p = days.map((h) => h.protein).filter((v) => v > 0), k = days.map((h) => h.kcal).filter((v) => v > 0);
  const st = days.map((h) => h.steps).filter((v) => v > 0), ac = days.map((h) => h.active).filter((v) => v > 0);
  return { protein: p.length ? Math.round(avg(p)) : null, proteinDays: p.length, proteinTarget: P.rules.protein, kcal: k.length ? Math.round(avg(k)) : null, kcalDays: k.length,
    steps: st.length ? Math.round(avg(st)) : null, activeKcal: ac.length ? Math.round(avg(ac)) : null };
}
function sleepPattern(date) {
  const P = plan(), n = Array.from({ length: 14 }, (_, i) => healthOn(addDays(date, -i))).filter((h) => h?.sleep);
  if (!n.length) return null;
  const st = n.filter((h) => h.sl?.deep != null), wk = n.filter((h) => h.sl?.wakeups != null);
  const on = n.filter((h) => h.sl?.on).map((h) => { const d = new Date(h.sl.on); return ((d.getHours() + 12) % 24) + d.getMinutes() / 60; });
  const sd = on.length >= 4 ? Math.sqrt(avg(on.map((x) => (x - avg(on)) ** 2))) : null;
  return { avgH: r1(avg(n.map((h) => h.sleep / 60))), nights: n.length, targetH: P.rules.sleepTarget, nightsOnTarget: n.filter((h) => h.sleep / 60 >= P.rules.sleepTarget).length,
    deep: st.length ? Math.round(avg(st.map((h) => h.sl.deep))) : null, rem: st.length ? Math.round(avg(st.map((h) => h.sl.rem))) : null,
    wakeups: wk.length ? r1(avg(wk.map((h) => h.sl.wakeups))) : null, bedtimeSpreadMin: sd != null ? Math.round(sd * 60) : null };
}
function consistency(date) {
  const P = plan(), L = lifts(), liftDates = new Set(L.map((s) => s.date)), weeks = [];
  for (let w = 7; w >= 0; w--) { const end = addDays(date, -w * 7), start = addDays(end, -6); weeks.push(L.filter((s) => s.date >= start && s.date <= end).length); }
  // planned lift days you missed, by weekday (only once you'd started logging)
  const first = L[0]?.date, miss = {};
  if (first) for (let i = 1; i <= 56; i++) {
    const d = addDays(date, -i); if (d < first) break;
    const dp = dayPlan(d), S = dp.lift ? P.sessions[dp.lift] : null;
    if (S?.kind !== "lift") continue;
    const k = DOW[parse(d).getDay()]; miss[k] = miss[k] || { planned: 0, done: 0 };
    miss[k].planned++;
    if (liftDates.has(d) || liftDates.has(addDays(d, 1)) || liftDates.has(addDays(d, -1))) miss[k].done++;
  }
  const soreAreas = {};
  for (const c of get().checkins.filter((c) => c.date >= addDays(date, -30))) for (const a of c.areas || []) soreAreas[a] = (soreAreas[a] || 0) + 1;
  return { liftsPerWeek8: weeks, streak: streak(date), byWeekday: miss, soreAreas30: soreAreas };
}

// ── How Atlas's own advice turned out ────────────────
// Changes you applied from the Atlas chat (tweaks): did you do the workout that day, and did a new weight land inside
// the rep range? This is how Atlas learns whether its suggestions fit you.
function advice(date) {
  const T = get().tweaks || {}, L = lifts(), out = { days: 0, trained: 0, weight: { n: 0, held: 0, skipped: 0 }, swaps: 0, drops: 0, recent: [] };
  for (const [d, list] of Object.entries(T)) {
    if (d > date || d < addDays(date, -90) || !list?.length) continue;
    out.days++;
    const s = L.find((x) => x.date === d); if (s) out.trained++;
    for (const t of list) {
      if (t.swap) out.swaps++;
      if (t.drop) out.drops++;
      if (t.weight && s) {
        const e = s.ex.find((x) => norm(x.name) === norm(t.ex) || norm(x.name).includes(norm(t.ex)) || x.id === t.ex);
        const all = e?.sets.filter((q) => q.done) || [];
        if (!all.length) continue;
        // only the sets done at the weight Atlas suggested count; a different weight means the advice wasn't used
        const sets = all.filter((q) => Math.abs(q.w - t.weight) < 0.6);
        if (!sets.length) { out.weight.skipped++; out.recent.push(`${d} ${e.name}: suggested ${t.weight} lb, used ${[...new Set(all.map((q) => q.w))].join("/")} lb instead`); continue; }
        const ok = sets.every((q) => q.r >= lowRep(e.reps));
        out.weight.n++; if (ok) out.weight.held++;
        out.recent.push(`${d} ${e.name} ${t.weight} lb: ${sets.map((q) => q.r).join(", ")} reps (${ok ? "held" : "missed the range"})`);
      }
    }
  }
  out.recent = out.recent.slice(-5);
  const ps = predictionStats(date);
  out.predictions = ps.ready ? { within1: ps.within1, recent: ps.recent, earlier: ps.earlier, sets: ps.n, avgMiss: ps.mae } : null;
  return out;
}

// ── The summary Atlas reads ──────────────────────────
let memo = { k: "", v: null };
export function atlasDigest(date = iso()) {
  const k = `${date}:${revision()}:${Object.keys(get().health).length}`;
  if (memo.k === k) return memo.v;
  const profiles = loggedExercises().map(({ id, name }) => liftProfile(id, name, date)).filter(Boolean).sort((a, b) => b.sessions - a.sessions).slice(0, 14);
  const v = { v: 1, at: Date.now(), date, lifts: profiles, links: healthLinks(date).slice(0, 8), liftDays: liftDays(date).length,
    body: bodyweight(date), fuel: fuel(date), sleep: sleepPattern(date), habits: consistency(date), advice: advice(date) };
  memo = { k, v };
  return v;
}

// ── Noticing cards from what's been learned ──────────
// Up to three, each leading with a number: the clearest health link, a lift that needs a different approach,
// and the weekday you most often miss.
export function learnedCards(date = iso()) {
  const d = atlasDigest(date), out = [];
  const link = d.links.find((l) => l.strength === "clear") || d.links.find((l) => l.strength === "hint" && l.days >= 10);
  if (link) {
    const up = link.diffPct > 0, s = `${up ? "+" : ""}${link.diffPct}%`;
    out.push({ stat: s, unit: "strength", tone: link.strength === "clear" ? "good" : "info", t: `${link.short} moves your lifts`,
      d: `When ${linkPhrase(link)}, you lift ${Math.abs(link.diffPct)}% ${up ? "stronger" : "weaker"} (${link.days} days).` });
  }
  const stall = d.lifts.find((l) => l.stalled), slip = d.lifts.find((l) => l.jumps && l.jumps.tried >= 3 && l.jumps.held / l.jumps.tried < 0.5);
  if (stall) out.push({ stat: `${stall.best.daysSince}`, unit: "days", tone: "watch", t: `${stall.n} has stalled`, d: `No new best in ${stall.best.sessionsSince} sessions. Ask Atlas for a different rep range or swap.` });
  else if (slip) out.push({ stat: `${slip.jumps.held}/${slip.jumps.tried}`, unit: "jumps", tone: "watch", t: `${slip.n} jumps are too big`, d: "Most weight jumps missed the range next time. Add reps first, then weight." });
  const wk = Object.entries(d.habits.byWeekday).filter(([, x]) => x.planned >= 3).map(([k, x]) => ({ k, rate: x.done / x.planned, ...x })).sort((a, b) => a.rate - b.rate)[0];
  if (wk && wk.rate < 0.6) out.push({ stat: `${wk.done}/${wk.planned}`, unit: "done", tone: "watch", t: `${wk.k} lifts often slip`, d: `You've done ${wk.done} of ${wk.planned} planned ${wk.k} lifts lately. Ask Atlas to move or shorten it.` });
  return out.slice(0, 3);
}
