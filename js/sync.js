// Cloud sync with Supabase. Everything goes through database functions that require your private
// sync key (made on your phone, never in this public code). The URL and publishable key below are
// public by design: without your sync key they can't read or write anything.
import { get, save, onSave, iso } from "./store.js";
import { parseSleep } from "./sleep.js";

export const SUPABASE_URL = "https://yifgdxcmcaiqnojtqzft.supabase.co";
export const SUPABASE_KEY = "sb_publishable_SAcDe3rORrvObMdXpgpFnA_rxwhNtkz";

const listeners = new Set();
export const onSynced = (fn) => listeners.add(fn);
export const status = { state: "off", at: null, error: null };
const emit = () => listeners.forEach((f) => { try { f(status); } catch {} });

export function newKey() { const a = new Uint8Array(32); crypto.getRandomValues(a); return [...a].map((b) => b.toString(16).padStart(2, "0")).join(""); }
export const enabled = () => !!get().settings.syncKey;

async function rpc(fn, args) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" }, body: JSON.stringify(args) });
  const txt = await r.text(); let body = null; try { body = txt ? JSON.parse(txt) : null; } catch { body = txt; }
  if (!r.ok) throw new Error(body?.message || `Server said ${r.status}`);
  return body;
}

// what goes to the cloud: everything except the in-progress workout and device-only settings
function outgoing() {
  const D = get(), { syncKey, ...settings } = D.settings;
  const todayLift = D.digest || null;
  let widget = null; try { widget = widgetSource?.() || null; } catch {}
  let learn = null; try { learn = learnSource?.() || null; } catch {}
  return { sessions: D.sessions, checks: D.checks, checkins: D.checkins, loads: D.loads, weights: D.weights, planOverride: D.planOverride, settings, digest: todayLift, widget, learn, tweaks: D.tweaks, v: 1 };
}
// what Rep has learned from your whole history (js/learn.js), for Atlas on your computer
let learnSource = null;
export const setLearnSource = (fn) => (learnSource = fn);
// the Home Screen widget reads a small summary the app keeps fresh (set from app.js, which knows the training logic)
let widgetSource = null;
export const setWidgetSource = (fn) => (widgetSource = fn);

// union merges so two devices never lose a workout
const byKey = (a = [], b = [], k) => { const m = new Map(); for (const x of [...a, ...b]) m.set(k(x), { ...m.get(k(x)), ...x }); return [...m.values()]; };
function mergeIn(remote) {
  const D = get(), R = remote || {};
  D.sessions = byKey(R.sessions, D.sessions, (s) => s.id);
  D.loads = byKey(R.loads, D.loads, (l) => l.id);
  D.weights = byKey(R.weights, D.weights, (w) => w.date);
  D.checkins = byKey(R.checkins, D.checkins, (c) => `${c.date}|${c.level}|${(c.areas || []).join()}`);
  for (const [k, v] of Object.entries(R.checks || {})) D.checks[k] = [...new Set([...(D.checks[k] || []), ...v])];
  if (R.planOverride && !D.planOverride) D.planOverride = R.planOverride;
}

let pushT, busy = false;
export async function syncNow() {
  if (!enabled() || busy) return;
  busy = true; status.state = "syncing"; emit();
  try {
    const key = get().settings.syncKey;
    const res = await rpc("rep_pull", { p_key: key });
    mergeIn(res?.data);
    const D = get();
    for (const h of res?.health || []) {
      const cur = D.health[h.date] || {}, x = h.x || {}, num = (v) => (v == null || v === "" || !Number.isFinite(+v) ? null : +v);
      const row = { sleep: h.sleep, hrv: h.hrv, rhr: h.rhr, steps: h.steps, active: h.active, kcal: h.kcal, protein: h.protein,
        exMin: num(x.exmin), hrAvg: num(x.hravg), hrMax: num(x.hrmax), apple: num(x.apple_sleep) };
      const next = { ...cur, ...Object.fromEntries(Object.entries(row).filter(([, v]) => v != null).map(([k, v]) => [k, +v])), src: h.src || "sync" };
      // raw sleep samples become one compact night summary (stages, wake-ups, when you fell asleep); the raw text isn't kept
      if (x.sleep_samples) { const sl = parseSleep(x.sleep_samples); if (sl) { next.sl = sl; if (!next.sleep) next.sleep = sl.asleep; } }
      // Health Auto Export with sleep summarised: stages and times, but no wake-up count
      else if (x.sleep_agg && !next.sl?.hyp) { const g = x.sleep_agg, f = /min/i.test(g.units || "") ? 1 : 60, m = (v) => (v == null ? 0 : Math.round(v * f)); const on = Date.parse(g.start), off = Date.parse(g.end);
        if (on && off) next.sl = { on, off, deep: m(g.deep), rem: m(g.rem), core: m(g.core), awake: m(g.awake), asleep: m(g.deep) + m(g.rem) + m(g.core) || Math.round((next.sleep || 0)), wakeups: null, hyp: null }; }
      D.health[h.date] = next;
    }
    D.schedule = res?.schedule || [];
    D.notes = res?.notes || [];
    // what Atlas remembers comes as a "memory" note; keep the newest on this phone, since older notes roll off the list
    for (const n of D.notes.filter((q) => q.topic === "memory")) {
      if (D.atlasMemory && D.atlasMemory.at >= n.at) continue;
      try { D.atlasMemory = { ...JSON.parse(n.body), at: n.at }; } catch {}
    }
    if (typeof res?.about === "string") D.settings.about = res.about; // your About me lives in your database
    save(true);
    await rpc("rep_push", { p_key: key, p_data: outgoing() });
    Object.assign(status, { state: "ok", at: Date.now(), error: null });
  } catch (e) { Object.assign(status, { state: "error", error: e.message }); }
  busy = false; emit();
}
export function schedulePush() {
  if (!enabled()) return;
  clearTimeout(pushT);
  pushT = setTimeout(async () => { try { await rpc("rep_push", { p_key: get().settings.syncKey, p_data: outgoing() }); Object.assign(status, { state: "ok", at: Date.now(), error: null }); } catch (e) { Object.assign(status, { state: "error", error: e.message }); } emit(); }, 2500);
}
export async function sendHealth(rows) { if (enabled()) return rpc("health_upsert", { p_key: get().settings.syncKey, p_rows: rows }); }
// Web push: the public VAPID key identifies Rep's server to Apple. The private half stays in the database.
export const VAPID_PUBLIC = "BCN5X84QuRpwRRAJHMZogwbYQ6yhKUtiVJ5DyFublG5SgROR8GgZAtou2aDLD8Qr_H8Ca6rQKBHtCIZX5Dc-gE8";
export async function pushSubscribe(sub) { return rpc("push_subscribe", { p_key: get().settings.syncKey, p_sub: sub }); }
export async function noteSeen(id) { if (enabled()) return rpc("note_seen", { p_key: get().settings.syncKey, p_id: id }).catch(() => {}); }

// push local changes automatically (save(true) = came from sync, don't echo)
onSave((fromSync) => { if (!fromSync) schedulePush(); });

// About me is stored privately in your database (profile table), so Atlas on your PC can read it too
let aboutT;
export function saveAbout(text) { if (!enabled()) return; clearTimeout(aboutT); aboutT = setTimeout(() => rpc("profile_set", { p_key: get().settings.syncKey, p_about: text }).catch(() => {}), 1200); }

// ── Atlas chat ──
// The app posts a message; a small worker on your own computer answers it with the Claude app on your plan.
export const atlasSend = (body, ctx) => rpc("atlas_send", { p_key: get().settings.syncKey, p_body: body, p_ctx: ctx || null });
export const atlasThread = (after = 0) => rpc("atlas_thread", { p_key: get().settings.syncKey, p_after: after });
export const atlasAnswered = (id, body) => rpc("atlas_answered", { p_key: get().settings.syncKey, p_id: id, p_body: body });
