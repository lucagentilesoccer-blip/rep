// Everything is saved on this phone (localStorage). Export a backup from Settings.
import { PLAN as DEFAULT_PLAN } from "./plan.js";

const KEY = "rep.v1";
const blank = () => ({
  sessions: [],          // finished workouts
  active: null,          // workout in progress
  checks: {},            // routine ticks: { "2026-12-03:ptCore": ["side-plank", ...] }
  checkins: [],          // { date, level, areas:[], flags:[] }
  health: {},            // { "2026-12-03": { sleep(min), hrv, rhr, steps, active, kcal, protein, src } }
  loads: [],             // practices/games: { id, date, kind, min, rpe }
  weights: [],           // bodyweight: { date, lb }
  schedule: [],          // practices/games from your calendar (via Claude): { id, start, end, kind, title }
  notes: [],             // notes Claude, Claude Duet or Atlas left: { id, at, author, body, topic }
  atlas: [],             // Atlas chat thread: { id, role, body, actions, status, created_at }
  tweaks: {},            // { "2026-12-03": [{ ex, swap, sets, weight, drop }] } changes Atlas made to a day's workout
  digest: null,          // today's plan summary, used for push reminders
  settings: {
    cycleStart: iso(mondayOf(new Date())),
    fullDay: true,
    sound: true,
    silent: false,       // sounds play even with the silent switch on; iOS then pauses your music, so it's off by default
    mixV: 1,             // set once "Play in silent mode" went off by default (8.19.8)
    wake: true,
    games: {},           // { "2026-12-05": 0|1|2 } weekend game count per weekend
    about: "",           // "About me" for Ask Claude. Stays on this phone.
    bar: 35,             // empty bar weight (lb)
    plates: [45, 25, 10],// plates you own (lb, each)
    dumbbells: [5, 8, 10, 20], // dumbbells you own (lb, each)
  },
  planOverride: null,    // edited plan JSON from Settings
});

let db = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blank();
    const d = JSON.parse(raw);
    const b = blank();
    const settings = { ...b.settings, ...(d.settings || {}) };
    // 8.19.8: "Play in silent mode" paused music at every sound, and it was on for everyone. Off once, then it's your call.
    if (!(d.settings || {}).mixV) { settings.silent = false; settings.mixV = 1; }
    return { ...b, ...d, settings };
  } catch {
    return blank();
  }
}

const saveHooks = new Set();
export const onSave = (fn) => saveHooks.add(fn);
// Bumped on every save so derived lists (like logic.js lifts()) know when to rebuild.
let rev = 0;
export const revision = () => rev;
export function save(fromSync = false) {
  rev++;
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { console.warn("save failed", e); }
  saveHooks.forEach((f) => { try { f(fromSync); } catch {} });
}

export const get = () => db;
export function replaceAll(next) { db = { ...blank(), ...next, settings: { ...blank().settings, ...(next.settings || {}) } }; save(); }
export function wipe() { db = blank(); save(); }

export function plan() { return db.planOverride || DEFAULT_PLAN; }
export const defaultPlan = DEFAULT_PLAN;

// ── dates (local, never UTC) ─────────────────────────
export function iso(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function parse(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
export function mondayOf(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); const k = (x.getDay() + 6) % 7; x.setDate(x.getDate() - k); return x; }
export function daysBetween(a, b) { return Math.round((parse(b) - parse(a)) / 864e5); }
export function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
