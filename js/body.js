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
// Your normal and how much you usually vary around it. With a week of readings the spread is your own;
// before that it falls back to a typical spread (HRV about 15%, resting HR about 5%).
function norm(key, date, fallbackCv, days = 21) {
  const v = []; for (let i = 1; i <= days; i++) { const h = get().health[addDays(date, -i)]; if (h?.[key] != null) v.push(+h[key]); }
  if (v.length < 3) return null;
  const m = avg(v), sd = v.length >= 7 ? Math.sqrt(avg(v.map((x) => (x - m) ** 2))) : 0;
  return { m, sd: Math.max(sd, m * fallbackCv * 0.5) || m * fallbackCv, n: v.length, own: v.length >= 7 };
}

// ── Readiness (0-100) ────────────────────────────────
// Sleep, HRV and resting HR vs your own baseline, today's soreness, and the last 2 days of load.
// sim = { h, ck } to ask "what would readiness be with these numbers?" (used for tomorrow's forecast)
export function readiness(date = iso(), sim = null) {
  const P = plan(), h = (sim ? sim.h : healthOn(date)) || {}, parts = [];
  // with a full night from the Watch, the sleep score (duration, bedtime, wake-ups) stands in for plain hours
  const ss = sim ? null : sleepScore(date);
  if (h.sleep != null) parts.push({ k: "Sleep", w: 0.35, s: ss && !ss.est ? ss.score : clamp((h.sleep / 60 / P.rules.sleepTarget) * 100, 0, 100), v: hm(h.sleep), d: ss && !ss.est ? `Sleep score ${ss.score}` : h.sleep / 60 >= P.rules.sleepTarget ? "On target" : shortBy(P.rules.sleepTarget - h.sleep / 60) });
  const bh = baseline("hrv", date);
  // Apple Watch HRV is spot readings and noisy night to night, so the score uses a 3-day average against your
  // 3-week normal (the trend is what research finds useful), and gives it a bit less weight than sleep.
  const hv3 = sim ? [h.hrv].filter((v) => v != null) : [0, 1, 2].map((i) => healthOn(addDays(date, -i))?.hrv).filter((v) => v != null), hva = hv3.length ? avg(hv3) : null;
  // Scored against your own normal and your own day-to-day spread: your usual reading lands at 75 (fine to train),
  // one usual swing better or worse moves it about 15. Until there's a baseline it's shown but doesn't count.
  const nh = sim ? (bh ? { m: bh, sd: bh * 0.15 } : null) : norm("hrv", date, 0.15);
  if (h.hrv != null) parts.push({ k: "HRV", w: nh ? 0.2 : 0, s: nh ? clamp(75 + ((hva - nh.m) / nh.sd) * 15, 0, 100) : null, v: `${Math.round(h.hrv)} ms`, d: nh ? `${delta(hva, nh.m, "ms")}${hv3.length > 1 ? ", 3-day avg" : ""}` : "Building your baseline, not counted yet" });
  const br = baseline("rhr", date);
  const nr = sim ? (br ? { m: br, sd: br * 0.05 } : null) : norm("rhr", date, 0.05);
  if (h.rhr != null) parts.push({ k: "Resting HR", w: nr ? 0.15 : 0, s: nr ? clamp(75 - ((h.rhr - nr.m) / nr.sd) * 15, 0, 100) : null, v: `${Math.round(h.rhr)} bpm`, d: nr ? delta(h.rhr, nr.m, "bpm") : "Building your baseline, not counted yet" });
  const ck = sim ? sim.ck : get().checkins.filter((c) => c.date === date).pop();
  if (ck) parts.push({ k: "Soreness", w: 0.25, s: 100 - ck.level * 10, v: `${ck.level}/10`, d: ck.areas?.length ? ck.areas.join(" + ") : "Overall" });
  // Training in the last two days. A rest day counts too (it's good news), as long as you've been training lately.
  const ld = load2d(date), training = ld > 0 || lifts().some((s) => s.date >= addDays(date, -14) && s.date <= date);
  if (training) parts.push({ k: "Last 48 h", w: 0.12, s: clamp(100 - (ld / 1200) * 60, 25, 100), v: ld ? `${Math.round(ld)} load` : "Rest", d: ld > 900 ? "Heavy couple of days" : ld ? "Manageable" : "Rested" });
  const counted = parts.filter((p) => p.w > 0);
  if (!counted.length) return null;
  // Never let one number be the whole score: with a single signal, the result is pulled halfway toward a neutral 70
  // and flagged, so one short night or one sore morning can't swing it to an extreme on its own.
  const W = counted.reduce((t, p) => t + p.w, 0), raw = counted.reduce((t, p) => t + p.s * p.w, 0) / W;
  const score = Math.round(counted.length >= 2 ? raw : (raw + 70) / 2);
  const band = score >= 75 ? { key: "ready", t: "Ready to push", d: "Hit the top of your ranges today." } : score >= 50 ? { key: "steady", t: "Train steady", d: "Do the plan, but don't chase PRs." } : { key: "low", t: "Recover first", d: "Minimum session or recovery. Sleep early tonight." };
  const confidence = counted.length >= 4 ? "high" : counted.length >= 2 ? "medium" : "low";
  return { score, parts, ...band, signals: counted.length, confidence, partial: counted.length < 3 };
}
const hm = (min) => `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, "0")}`;
const delta = (v, b, u) => { const d = Math.round(v - b); return d === 0 ? "At your baseline" : `${d > 0 ? "+" : ""}${d} ${u} vs your normal`; };
// 2m, 45m, 1h 05
const dur = (m) => (m < 60 ? `${Math.round(m)}m` : hm(m));
export { hm, baseline, dur };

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

// ── The four scores ──────────────────────────────────
// Sleep: Apple's own Sleep Score can't be read by any app, so Rep rebuilds it from the same raw data with a formula
// fitted to Apple's per-night scores (duration 50, bedtime 30, interruptions 20). When you type Apple's real score on
// a night, Rep learns the gap and corrects for it on every other night.
const noonMin = (ms) => { const d = new Date(ms); return (d.getHours() * 60 + d.getMinutes() - 720 + 1440) % 1440; };
function sleepRaw(date) {
  const h = healthOn(date); if (!h) return null;
  const sl = h.sl, hours = (sl ? sl.asleep : h.sleep || 0) / 60;
  if (!hours) return null;
  const D = clamp(50 - 1.25 * Math.pow(Math.max(0, 8.8 - hours), 2.5), 0, 50);
  if (!sl) return { D, B: 26, I: 18.5, est: true, hours };
  const prev = []; for (let i = 1; i <= 21 && prev.length < 13; i++) { const p = healthOn(addDays(date, -i)); if (p?.sl?.on) prev.push(noonMin(p.sl.on)); }
  const late = prev.length ? noonMin(sl.on) - avg(prev) : 0;
  const B = clamp(30 - 0.14 * Math.pow(Math.max(0, late - 13), 1.1), 0, 30);
  const I = sl.wakeups == null ? 18.5 : clamp(20 - 0.5 * Math.max(0, sl.wakeups - 1), 0, 20);
  return { D, B, I, est: false, hours, late: Math.round(late), base: prev.length, sl };
}
export function sleepCalibration(date = iso()) {
  const gaps = [];
  for (let i = 0; i < 40 && gaps.length < 10; i++) { const d = addDays(date, -i), h = healthOn(d); if (h?.apple && h.sl) { const r = sleepRaw(d); if (r) gaps.push(h.apple - (r.D + r.B + r.I)); } }
  if (!gaps.length) return { off: 0, n: 0 };
  const g = [...gaps].sort((a, b) => a - b);
  return { off: clamp(g[Math.floor(g.length / 2)], -15, 15), n: gaps.length };
}
export function sleepScore(date = iso()) {
  const h = healthOn(date), r = sleepRaw(date); if (!r) return h?.apple ? { score: h.apple, apple: true, parts: [] } : null;
  const cal = sleepCalibration(date), raw = r.D + r.B + r.I;
  const score = h.apple ? Math.round(h.apple) : Math.round(clamp(raw + (r.est ? 0 : cal.off), 0, 100));
  const band = score >= 96 ? "Very high" : score >= 81 ? "High" : score >= 61 ? "OK" : score >= 41 ? "Low" : "Very low";
  const parts = [
    { k: "Duration", max: 50, v: r.D, d: `${hm(r.hours * 60)} asleep` },
    { k: "Bedtime", max: 30, v: r.B, d: r.est ? "A guess until your Watch sends stages" : !r.base ? "Building your average" : Math.abs(r.late) < 10 ? "Right on your usual time" : `${dur(Math.abs(r.late))} ${r.late > 0 ? "later" : "earlier"} than usual` },
    { k: "Interruptions", max: 20, v: r.I, d: r.est ? "A guess until your Watch sends stages" : r.sl.wakeups == null ? `${r.sl.awake}m awake, wake-ups need raw sleep data` : `${r.sl.wakeups} wake-up${r.sl.wakeups === 1 ? "" : "s"}, ${r.sl.awake}m awake` },
  ];
  return { score, band, parts, est: r.est, apple: !!h.apple, cal, sl: r.sl || null, hours: r.hours };
}

// Strain: how hard today was, 0 to 100. Logged lifts and practices plus what the Watch saw, scaled to your own
// typical training day (that lands near 55). The target band comes from recovery: more recovered, more strain.
// Heart rate: the day's exercise minutes at an effort read from how high your heart rate went, compared with the highest
// it has gone in the last 60 days and your resting rate. Only daily numbers come from the Watch, so this is the day's hardest effort.
function hrLoad(date, h) {
  if (!h.hrMax || !h.exMin) return 0;
  let top = h.hrMax; for (let i = 1; i <= 60; i++) top = Math.max(top, healthOn(addDays(date, -i))?.hrMax || 0);
  const rest = h.rhr || 60, f = clamp((h.hrMax - rest) / Math.max(30, top - rest), 0, 1);
  return Math.round(h.exMin * (2 + 7 * f));
}
export function strainLoad(date) {
  const logged = loadOn(date), h = healthOn(date) || {};
  const watch = Math.max(h.active ? h.active * 0.9 : h.exMin ? h.exMin * 5 : 0, hrLoad(date, h));
  return { logged, watch, total: Math.max(logged, watch) + 0.25 * Math.min(logged, watch) };
}
export function strain(date = iso()) {
  const days = []; for (let i = 1; i <= 28; i++) { const t = strainLoad(addDays(date, -i)).total; if (t > 60) days.push(t); }
  const typical = days.length >= 3 ? avg(days) : 520, k = Math.max(250, typical * 1.2);
  const L = strainLoad(date), pct = Math.round(100 * (1 - Math.exp(-L.total / k)));
  const rec = readiness(date), mid = rec ? 22 + rec.score * 0.55 : 55, target = [Math.round(mid - 10), Math.round(mid + 10)];
  const parts = [];
  for (const s of lifts()) if (s.date === date) parts.push({ k: s.title || "Lift", v: liftLoad(s) });
  for (const l of get().loads) if (l.date === date) parts.push({ k: l.label || l.kind || "Session", v: l.min * l.rpe });
  for (const r of routineLoads(date)) parts.push(r);
  if (L.watch > L.logged) parts.push({ k: "Watch heart rate and activity", v: Math.round(L.watch - L.logged) });
  const where = pct < target[0] ? "under" : pct > target[1] ? "over" : "in";
  return { pct, target, where, parts, load: Math.round(L.total), typical: Math.round(typical), watch: !!(healthOn(date)?.active || healthOn(date)?.exMin) };
}

// Energy bank: your body battery. It starts the day at your recovery score when you wake, drains a little every
// waking hour and a lot for hard training, and is projected forward to bedtime.
export function energy(date = iso(), now = Date.now()) {
  const rec = readiness(date), h = healthOn(date) || {}, start = rec ? rec.score : 70;
  const day0 = parse(date).getTime(), wake = h.sl?.off && h.sl.off > day0 && h.sl.off < day0 + 14 * H ? h.sl.off : day0 + 7 * H;
  const bed = day0 + 22.5 * H, st = strain(date);
  // when the day's training happened, so the drop shows at the right time
  const hits = [];
  for (const s of lifts()) if (s.date === date) hits.push({ t: s.endedAt || s.startedAt, v: liftLoad(s) });
  for (const l of get().loads) if (l.date === date) hits.push({ t: day0 + 18 * H, v: l.min * l.rpe });
  for (const r of routineLoads(date)) hits.push({ t: day0 + 8 * H, v: r.v });
  const totalHit = hits.reduce((t, x) => t + x.v, 0) || 1, trainDrain = st.pct * 0.4;
  const at = (t) => {
    if (t <= wake) return start;
    const awake = (t - wake) / H, base = start - awake * 2.4 * (start / 80);
    const trained = hits.filter((x) => x.t <= t).reduce((s2, x) => s2 + x.v, 0) / totalHit * trainDrain;
    return clamp(Math.round(base - trained), 3, 100);
  };
  const curve = []; for (let t = wake; t <= bed; t += H / 2) curve.push({ t, v: at(t), past: t <= now });
  return { now: at(Math.min(now, bed)), start, wake, bed, curve, atBed: at(bed), nowT: now };
}
export function scoreHistory(kind, days = 14, date = iso()) {
  return Array.from({ length: days }, (_, i) => {
    const d = addDays(date, i - days + 1);
    const v = kind === "sleep" ? sleepScore(d)?.score : kind === "recovery" ? readiness(d)?.score : kind === "strain" ? (strainLoad(d).total ? strain(d).pct : 0) : null;
    return { date: d, v: v ?? null };
  });
}

// ── Training load (session RPE × minutes) ────────────
// Routines you tick off (abs, PT core, leg flush) count too: about 4 minutes an exercise at the effort that routine asks for.
// The before-bed reset is left out. Edit these numbers to make a routine weigh more or less.
const ROUTINE_RPE = { abs: 8, ptCore: 6.5, ptCoreEasy: 5, ptLegs: 6, flush: 3.5, weekendAM: 3.5, recovery: 2.5 };
export function routineLoads(date) {
  const P = plan(), out = [];
  for (const [id, S] of Object.entries(P.sessions)) {
    if (S.kind !== "routine" || !ROUTINE_RPE[id]) continue;
    const ticked = (get().checks[`${date}:${id}`] || []).length; if (!ticked) continue;
    out.push({ k: S.title, v: Math.round(ticked * 4 * ROUTINE_RPE[id]) });
  }
  return out;
}
export function loadOn(date) {
  let t = 0;
  for (const r of routineLoads(date)) t += r.v;
  for (const l of get().loads) if (l.date === date) t += l.min * l.rpe;
  for (const s of lifts()) if (s.date === date) t += liftLoad(s);
  return t;
}
// One lift session's load: minutes times effort (session RPE). Minutes are capped by the work actually logged
// (about 4 minutes a set plus 10), so leaving Rep open after you finish doesn't inflate it; effort comes from how
// you rated your sets (easy 5, solid 7, hard 8.5, all-out 10), 7 when you didn't rate them.
const RPE = { easy: 5, solid: 7, hard: 8.5, max: 10 };
export function liftLoad(s) {
  const sets = (s.ex || []).flatMap((e) => (e.sets || []).filter((x) => x.done));
  const open = Math.max(0, ((s.endedAt || s.startedAt) - s.startedAt) / 6e4);
  const mins = Math.max(15, Math.min(open || sets.length * 3, sets.length * 4 + 10));
  const rated = sets.map((x) => RPE[x.rpe]).filter(Boolean);
  const rpe = rated.length ? rated.reduce((a, c) => a + c, 0) / rated.length : 7;
  return Math.round(mins * rpe);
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
  // return the loadable total, not the input: 54.99 rounds to 10 a side, which is 55
  if (best.has(key)) { const t = bar + key * 2; return { total: t, side: best.get(key), exact: true, bar, lower: t, upper: t }; }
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
  const m = plateMath(total); if (m.exact) return m.total;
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

// "45 min short" under an hour, "1h 20 short" above, matching how sleep itself is written (7h 45).
export function shortBy(h) { const m = Math.round(h * 60); return m < 60 ? `${m} min short` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")} short`; }
