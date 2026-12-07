// Body intelligence: Apple Health data, readiness, muscle recovery, training load, plates, warm-ups, weekly recap.
import { get, save, plan, iso, parse, daysBetween, mondayOf } from "./store.js";
import { lifts, e1rm, exerciseHistory, streak } from "./logic.js";

const H = 36e5;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const addDays = (d, n) => { const x = parse(d); x.setDate(x.getDate() + n); return iso(x); };

// ── Apple Health ─────────────────────────────────────
// Accepts one day or many: { date, sleep, hrv, rhr, ... } | [ ... ] | { "2026-12-03": {...} }
// sleep may arrive in hours, minutes or seconds; it's stored in minutes.
export function ingestHealth(input, src = "sync") {
  const D = get(); let n = 0;
  const rows = Array.isArray(input) ? input : input?.date ? [input] : Object.entries(input || {}).map(([date, v]) => ({ date, ...v }));
  for (const r of rows) {
    if (!r?.date || !/^\d{4}-\d{2}-\d{2}/.test(r.date)) continue;
    const date = r.date.slice(0, 10), cur = D.health[date] || {};
    const num = (v) => (v === "" || v == null || isNaN(+v) ? undefined : +v);
    let sleep = num(r.sleep);
    if (sleep != null) sleep = sleep > 1440 ? sleep / 60 : sleep <= 24 ? sleep * 60 : sleep;
    const next = { ...cur, sleep: sleep ?? cur.sleep, hrv: num(r.hrv) ?? cur.hrv, rhr: num(r.rhr) ?? cur.rhr, steps: num(r.steps) ?? cur.steps, active: num(r.active) ?? cur.active, kcal: num(r.kcal) ?? cur.kcal, protein: num(r.protein) ?? cur.protein, src };
    D.health[date] = next; n++;
  }
  save(); return n;
}
export async function pullHealth() {
  const url = get().settings.healthUrl; if (!url) return null;
  const r = await fetch(url, { cache: "no-store" }); if (!r.ok) throw new Error(`Server said ${r.status}`);
  return ingestHealth(await r.json(), "server");
}
export const healthOn = (date) => get().health[date] || null;
function baseline(key, date, days = 21) {
  const v = []; for (let i = 1; i <= days; i++) { const h = get().health[addDays(date, -i)]; if (h?.[key] != null) v.push(h[key]); }
  return v.length >= 3 ? avg(v) : null;
}

// ── Readiness (0-100) ────────────────────────────────
// Sleep, HRV and resting HR vs your own baseline, today's soreness, and the last 2 days of load.
// sim = { h, ck } to ask "what would readiness be with these numbers?" (used for tomorrow's forecast)
export function readiness(date = iso(), sim = null) {
  const P = plan(), h = (sim ? sim.h : healthOn(date)) || {}, parts = [];
  if (h.sleep != null) parts.push({ k: "Sleep", w: 0.35, s: clamp((h.sleep / 60 / P.rules.sleepTarget) * 100, 0, 100), v: hm(h.sleep), d: h.sleep / 60 >= P.rules.sleepTarget ? "On target" : `${(P.rules.sleepTarget - h.sleep / 60).toFixed(1)} h short` });
  const bh = baseline("hrv", date);
  if (h.hrv != null) parts.push({ k: "HRV", w: 0.25, s: bh ? clamp(60 + ((h.hrv - bh) / (bh * 0.25)) * 40, 0, 100) : 70, v: `${Math.round(h.hrv)} ms`, d: bh ? delta(h.hrv, bh, "ms") : "Building your baseline" });
  const br = baseline("rhr", date);
  if (h.rhr != null) parts.push({ k: "Resting HR", w: 0.15, s: br ? clamp(60 - ((h.rhr - br) / (br * 0.08)) * 40, 0, 100) : 70, v: `${Math.round(h.rhr)} bpm`, d: br ? delta(h.rhr, br, "bpm") : "Building your baseline" });
  const ck = sim ? sim.ck : get().checkins.filter((c) => c.date === date).pop();
  if (ck) parts.push({ k: "Soreness", w: 0.25, s: 100 - ck.level * 10, v: `${ck.level}/10`, d: ck.areas?.length ? ck.areas.join(" + ") : "Overall" });
  const ld = load2d(date);
  if (ld > 0) parts.push({ k: "Last 48 h", w: 0.12, s: clamp(100 - (ld / 1200) * 60, 25, 100), v: `${Math.round(ld)} load`, d: ld > 900 ? "Heavy couple of days" : "Manageable" });
  if (!parts.length) return null;
  const W = parts.reduce((t, p) => t + p.w, 0);
  const score = Math.round(parts.reduce((t, p) => t + p.s * p.w, 0) / W);
  const band = score >= 75 ? { key: "ready", t: "Ready to push", d: "Hit the top of your ranges today." } : score >= 50 ? { key: "steady", t: "Train steady", d: "Do the plan, but don't chase PRs." } : { key: "low", t: "Recover first", d: "Minimum session or recovery. Sleep early tonight." };
  return { score, parts, ...band, partial: parts.length < 3 };
}
const hm = (min) => `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, "0")}`;
const delta = (v, b, u) => { const d = Math.round(v - b); return d === 0 ? "At your baseline" : `${d > 0 ? "+" : ""}${d} ${u} vs your normal`; };
export { hm, baseline };

// ── Tomorrow's readiness, before it happens ──────────
// Tonight's sleep is the one number you still control, so tomorrow is forecast twice: sleeping like you usually do
// (your last 7 nights) and sleeping your target. HRV drifts halfway back to your normal overnight; resting HR goes back
// to normal; soreness eases a point, unless you trained legs or practised today. Today's load still counts.
export function tomorrow(date = iso()) {
  const t = addDays(date, 1), P = plan(), sl = [];
  for (let i = 0; i < 7; i++) { const x = healthOn(addDays(date, -i)); if (x?.sleep) sl.push(x.sleep); }
  if (sl.length < 2) return null;
  const h = healthOn(date) || {}, bh = baseline("hrv", t), br = baseline("rhr", t);
  const hrv = h.hrv && bh ? bh + (h.hrv - bh) * 0.5 : bh ?? h.hrv, rhr = br ?? h.rhr;
  const ck0 = get().checkins.filter((c) => c.date === date).pop(), hard = loadOn(date) > 0;
  const ck = ck0 ? { ...ck0, level: Math.max(0, Math.min(10, ck0.level + (hard ? 0 : -1))) } : null;
  const usualMin = avg(sl), targetMin = (P.rules.sleepTarget || 8) * 60;
  const usual = readiness(t, { h: { sleep: usualMin, hrv, rhr }, ck }), best = readiness(t, { h: { sleep: Math.max(targetMin, usualMin), hrv, rhr }, ck });
  if (!usual || !best) return null;
  return { date: t, usual, best, usualMin, targetMin };
}

// ── Training load (session RPE × minutes) ────────────
export function loadOn(date) {
  let t = 0;
  for (const l of get().loads) if (l.date === date) t += l.min * l.rpe;
  for (const s of lifts()) if (s.date === date) t += Math.max(20, Math.round(((s.endedAt || s.startedAt) - s.startedAt) / 6e4)) * 7;
  return t;
}
function load2d(date) { return loadOn(addDays(date, -1)) + loadOn(date) * 0.5; }
export function loadSeries(days = 28, date = iso()) { return Array.from({ length: days }, (_, i) => { const d = addDays(date, i - days + 1); return { date: d, v: loadOn(d) }; }); }
export function acwr(date = iso()) {
  const s = loadSeries(28, date).map((x) => x.v), acute = s.slice(-7).reduce((a, b) => a + b, 0), chronic = s.reduce((a, b) => a + b, 0) / 4;
  return chronic > 0 ? { ratio: acute / chronic, acute, chronic } : null;
}

// ── Muscle recovery map ──────────────────────────────
export const MUSCLES = { chest: "Chest", shoulders: "Shoulders", biceps: "Biceps", triceps: "Triceps", upperback: "Upper back", lats: "Lats", core: "Core", glutes: "Glutes", quads: "Quads", hamstrings: "Hamstrings", adductors: "Groin / adductors", calves: "Calves" };
export function recovery(now = Date.now()) {
  const R = plan().rules, fatigue = Object.fromEntries(Object.keys(MUSCLES).map((m) => [m, 0])), last = {};
  const hit = (m, amt, t) => { if (fatigue[m] == null) return; const hrs = (now - t) / H, full = R.recoverHours[m] || 48; if (hrs < 0 || hrs > full) return; fatigue[m] += amt * (1 - hrs / full); last[m] = Math.max(last[m] || 0, t); };
  for (const s of lifts()) {
    const t = s.endedAt || s.startedAt; if ((now - t) / H > 96) continue;
    for (const e of s.ex) {
      const sets = e.sets.filter((x) => x.done).length; if (!sets) continue;
      const ms = e.muscles || exMuscles(e.id);
      ms.forEach((m, i) => hit(m, sets * (i === 0 ? 1 : 0.5), t));
    }
  }
  for (const l of get().loads) {
    const t = parse(l.date).getTime() + 20 * H; // evening
    const eq = (l.min * l.rpe) / 120; // a 90-min, RPE 6 practice ≈ 4.5 hard sets for the legs
    for (const m of R.sportMuscles) hit(m, eq, t);
  }
  const ck = get().checkins.filter((c) => daysBetween(c.date, iso(new Date(now))) <= 1).pop();
  const areaMap = { legs: ["quads", "hamstrings", "glutes", "adductors", "calves"], upper: ["chest", "shoulders", "biceps", "triceps", "upperback", "lats"], core: ["core"] };
  if (ck && ck.level > 3) for (const a of ck.areas || []) for (const m of areaMap[a] || []) fatigue[m] += (ck.level - 3) * 0.8;
  return Object.fromEntries(Object.entries(fatigue).map(([m, f]) => [m, { pct: Math.round(clamp(100 - (f / 8) * 100, 0, 100)), last: last[m] || null }]));
}
function exMuscles(id) {
  for (const S of Object.values(plan().sessions)) for (const e of S.ex) { if (e.id === id && e.muscles) return e.muscles; for (const a of e.alts || []) if (a.id === id) return e.muscles || []; }
  return [];
}
export const recTone = (p) => (p >= 80 ? "ready" : p >= 50 ? "steady" : "low");

// ── Plates ───────────────────────────────────────────
// Smallest set of plates per side that hits the target exactly; otherwise the closest you can load.
// Plates per side for a total, using only the plates you own. Counts are pairs (one plate for each side);
// without a count a plate is treated as unlimited. Fewest plates wins.
export function plateMath(total) {
  const { bar, plates } = get().settings, counts = get().settings.plateCounts || {}, ps = [...plates].sort((a, b) => b - a);
  const side = (total - bar) / 2;
  if (side <= 0) return { total: bar, side: [], exact: total === bar, bar, lower: bar, upper: null };
  const max = side + Math.max(...ps);
  let best = new Map([[0, []]]);
  for (const p of ps) {
    const c = counts[p] ?? 99, next = new Map(best);
    for (const [s0, list] of best) for (let k = 1; k <= c && s0 + k * p <= max + 0.001; k++) {
      const ns = Math.round((s0 + k * p) * 100) / 100, nl = [...list, ...Array(k).fill(p)];
      if (!next.has(ns) || next.get(ns).length > nl.length) next.set(ns, nl);
    }
    best = next;
  }
  const key = Math.round(side * 100) / 100;
  if (best.has(key)) return { total, side: best.get(key), exact: true, bar, lower: total, upper: total };
  const sums = [...best.keys()].sort((a, b) => a - b);
  const lo = sums.filter((x) => x < key).pop() ?? 0, hi = sums.find((x) => x > key);
  return { total, side: best.get(lo), exact: false, bar, lower: bar + lo * 2, upper: hi != null ? bar + hi * 2 : null };
}
// every total you can load, low to high (for stepping through weights that actually exist)
export function loadableTotals(limit = 600) {
  const out = []; let w = get().settings.bar;
  while (w <= limit) { out.push(w); const m = plateMath(w + 0.5); if (m.upper == null) break; w = m.upper; }
  return out;
}
export function loadable(total, dir = 0) {
  const m = plateMath(total); if (m.exact) return total;
  if (dir > 0) return m.upper ?? m.lower; if (dir < 0) return m.lower;
  return m.upper != null && m.upper - total < total - m.lower ? m.upper : m.lower;
}
export function nextLoadable(total) { return loadable(total + 1, 1); }
export function warmups(work) {
  const { bar } = get().settings; if (!work || work < bar + 40) return [];
  const steps = [[bar, 10], [work * 0.5, 6], [work * 0.7, 4], [work * 0.85, 2]];
  const out = []; for (const [w, r] of steps) { const lw = Math.max(bar, loadable(w, -1)); if (lw < work && !out.some((o) => o.w === lw)) out.push({ w: lw, r }); }
  return out;
}

// ── Weekly recap ─────────────────────────────────────
export function recap(date = iso()) {
  const mon = iso(mondayOf(parse(date))), sun = addDays(mon, 6);
  const L = lifts().filter((s) => s.date >= mon && s.date <= sun);
  const sets = L.reduce((t, s) => t + s.ex.reduce((a, e) => a + e.sets.filter((x) => x.done).length, 0), 0);
  const vol = L.reduce((t, s) => t + s.ex.reduce((a, e) => a + e.sets.filter((x) => x.done).reduce((b, x) => b + x.w * x.r, 0), 0), 0);
  const prs = [];
  for (const s of L) for (const e of s.ex) {
    if (!e.log) continue; const h = exerciseHistory(e.id), i = h.findIndex((x) => x.date === s.date); if (i <= 0) continue;
    const prior = Math.max(...h.slice(0, i).map((x) => x.e1rm)); if (h[i].e1rm > prior && !prs.some((p) => p.name === e.name)) prs.push({ name: e.name, w: h[i].best.w, r: h[i].best.r });
  }
  const sl = [], rd = []; for (let i = 0; i < 7; i++) { const d = addDays(mon, i); if (d > date) break; const h = healthOn(d); if (h?.sleep) sl.push(h.sleep); const r = readiness(d); if (r) rd.push(r.score); }
  const games = get().loads.filter((l) => l.date >= mon && l.date <= sun && l.kind === "game").length;
  const practices = get().loads.filter((l) => l.date >= mon && l.date <= sun && l.kind !== "game").length;
  return { mon, sun, lifts: L.length, sets, vol: Math.round(vol), prs, sleep: avg(sl), ready: avg(rd), games, practices, streak: streak(date) };
}

// ── weekly hard sets per muscle (main muscle 1, others 0.5) ──
export function muscleSets(days = 7, now = Date.now()) {
  const out = Object.fromEntries(Object.keys(MUSCLES).map((m) => [m, 0]));
  for (const s of lifts()) {
    if ((now - (s.endedAt || s.startedAt)) / 864e5 > days) continue;
    for (const e of s.ex) { const n = e.sets.filter((x) => x.done).length; (e.muscles || exMuscles(e.id)).forEach((m, i) => { if (out[m] != null) out[m] += n * (i === 0 ? 1 : 0.5); }); }
  }
  return out;
}
