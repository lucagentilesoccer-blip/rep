// Rep widget for Scriptable (free on the App Store).
// Shows today's workout, readiness, sleep and HRV, and your week, on the Home Screen or Lock Screen.
// Set it up from Rep: Settings → Home Screen widget. That copies this script with your sync key filled in.
// The key is stored in Scriptable's Keychain after the first run, never in this public file.

const KEY = ""; // filled in when you copy the script from Rep
const URL = "https://yifgdxcmcaiqnojtqzft.supabase.co/rest/v1/rpc/rep_widget";
const APIKEY = "sb_publishable_SAcDe3rORrvObMdXpgpFnA_rxwhNtkz";

const C = {
  slate: new Color("#0b1020"), chalk: new Color("#f5f3ee"), fog: new Color("#9aa3b5"), dim: new Color("#6b7486"),
  fresh: new Color("#3ddbb4"), steady: new Color("#f2b544"), drained: new Color("#f2556b"),
};
// the same readiness field as the app: the background is the data
const FIELD = { fresh: ["#1fbf9a", "#1f5f8c"], steady: ["#e0a238", "#a0562b"], drained: ["#e0485f", "#7a2c5e"], none: ["#6b7fd7", "#2c3a8c"] };
const LABEL = { fresh: "Ready to push", steady: "Steady", drained: "Take it easy" };

// ── data ────────────────────────────────────────────
function syncKey() {
  if (KEY) { Keychain.set("rep.key", KEY); return KEY; }
  return Keychain.contains("rep.key") ? Keychain.get("rep.key") : null;
}
async function askKey() {
  const a = new Alert();
  a.title = "Connect Rep";
  a.message = "Paste your sync key from Rep: Settings, Cloud sync, Use Rep on another device.";
  a.addTextField("Sync key");
  a.addAction("Save"); a.addCancelAction("Cancel");
  if ((await a.presentAlert()) === -1) return null;
  const k = a.textFieldValue(0).trim();
  if (k.length >= 32) Keychain.set("rep.key", k);
  return k.length >= 32 ? k : null;
}
const fm = FileManager.local(), cache = fm.joinPath(fm.documentsDirectory(), "rep-widget.json");
async function load(key) {
  try {
    const r = new Request(URL);
    r.method = "POST"; r.timeoutInterval = 12;
    r.headers = { apikey: APIKEY, "Content-Type": "application/json" };
    r.body = JSON.stringify({ p_key: key });
    const j = await r.loadJSON();
    if (r.response.statusCode >= 400) throw new Error(j?.message || `HTTP ${r.response.statusCode}`);
    fm.writeString(cache, JSON.stringify(j));
    return { ...j, fresh: true };
  } catch (e) {
    if (fm.fileExists(cache)) return { ...JSON.parse(fm.readString(cache)), fresh: false };
    return { error: e.message };
  }
}

// ── helpers ─────────────────────────────────────────
const pad = (n) => String(n).padStart(2, "0");
const isoLocal = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = isoLocal(new Date());
const hm = (min) => (min ? `${Math.floor(min / 60)}h${pad(Math.round(min % 60))}` : "—");
const timeOf = (t) => { const f = new DateFormatter(); f.useNoDateStyle(); f.useShortTimeStyle(); return f.string(new Date(t)); };
const weekday = (iso, len = "long") => { const f = new DateFormatter(); f.dateFormat = len === "long" ? "EEEE" : "EEEEE"; return f.string(new Date(`${iso}T12:00:00`)); };

function summarize(d) {
  const w = d.widget || {}, day = (w.days || []).find((x) => x.date === today);
  const h = (d.health || []).find((x) => x.date === today) || (d.health || [])[0] || {};
  const ready = w.ready && w.ready.date === today ? w.ready : null;
  const done = w.lastLift === today;
  const ev = (d.events || []).find((e) => isoLocal(new Date(e.start)) === today);
  let sub = "";
  if (!day) sub = "Open Rep to refresh";
  else if (done) sub = "Done today";
  else if (day.kind === "lift") sub = `${day.lifts} lifts`;
  else if (day.am) sub = day.am;
  else sub = "Recovery day";
  return {
    title: day ? day.title : "Rep", kind: day?.kind || "rest", sub, done,
    ready, band: ready?.key || "none", sleep: h.sleep, hrv: h.hrv,
    week: w.week ?? 0, planned: w.planned ?? 0, streak: w.streak ?? 0,
    days: (w.days || []).filter((x) => x.date >= today).slice(0, 7), ev, stale: !d.fresh,
  };
}

// ── drawing ─────────────────────────────────────────
function base(s) {
  const w = new ListWidget();
  const [a, b] = FIELD[s.band];
  const g = new LinearGradient();
  g.colors = [new Color(a, 0.95), new Color(b, 0.75), C.slate];
  g.locations = [0, 0.45, 1];
  g.startPoint = new Point(0, 0); g.endPoint = new Point(0.9, 1);
  w.backgroundGradient = g;
  w.refreshAfterDate = new Date(Date.now() + 30 * 60e3);
  return w;
}
function text(stack, str, font, color = C.chalk, lines = 1) {
  const t = stack.addText(str); t.font = font; t.textColor = color; t.lineLimit = lines; t.minimumScaleFactor = 0.6; return t;
}
function dot(stack, color, size = 8) { const d = stack.addStack(); d.size = new Size(size, size); d.cornerRadius = size / 2; d.backgroundColor = color; return d; }
const bandColor = (b) => C[b] || C.fog;

function small(s) {
  const w = base(s); w.setPadding(14, 15, 14, 15);
  const top = w.addStack(); top.centerAlignContent();
  text(top, weekday(today), Font.semiboldSystemFont(13), C.chalk);
  top.addSpacer();
  if (s.ready) { dot(top, bandColor(s.band), 7); top.addSpacer(4); text(top, String(s.ready.score), Font.heavySystemFont(14)); }
  w.addSpacer();
  text(w, s.title, Font.heavySystemFont(26), C.chalk, 2);
  w.addSpacer(3);
  text(w, s.sub, Font.mediumSystemFont(13), s.done ? C.fresh : C.fog);
  w.addSpacer(8);
  const bot = w.addStack(); bot.centerAlignContent();
  text(bot, `${s.week}/${s.planned}`, Font.heavySystemFont(14));
  bot.addSpacer(4); text(bot, "this week", Font.mediumSystemFont(12), C.fog);
  return w;
}

function medium(s) {
  const w = base(s); w.setPadding(14, 16, 14, 16);
  const row = w.addStack(); row.layoutHorizontally();
  // left: today's workout
  const L = row.addStack(); L.layoutVertically();
  text(L, s.ev ? `${weekday(today)}, ${s.ev.kind === "game" ? "game" : "practice"} ${timeOf(s.ev.start)}` : weekday(today), Font.semiboldSystemFont(13), C.chalk);
  L.addSpacer();
  text(L, s.title, Font.heavySystemFont(28), C.chalk, 1);
  L.addSpacer(2);
  text(L, s.sub, Font.mediumSystemFont(13), s.done ? C.fresh : C.fog);
  row.addSpacer();
  // right: readiness and Watch numbers
  const R = row.addStack(); R.layoutVertically(); R.size = new Size(92, 0);
  const rr = R.addStack(); rr.addSpacer(); rr.centerAlignContent();
  if (s.ready) { dot(rr, bandColor(s.band), 8); rr.addSpacer(5); }
  text(rr, s.ready ? String(s.ready.score) : "—", Font.heavySystemFont(30));
  const rl = R.addStack(); rl.addSpacer(); text(rl, s.ready ? LABEL[s.band] : "Check in", Font.mediumSystemFont(11), C.fog);
  R.addSpacer(8);
  for (const [v, k] of [[hm(s.sleep), "sleep"], [s.hrv ? String(Math.round(s.hrv)) : "—", "HRV"]]) {
    const q = R.addStack(); q.addSpacer(); q.centerAlignContent();
    text(q, v, Font.heavySystemFont(15)); q.addSpacer(4); text(q, k, Font.mediumSystemFont(11), C.fog);
  }
  w.addSpacer(10);
  // the next 7 days: a filled pill for lift days, today outlined
  const strip = w.addStack(); strip.layoutHorizontally(); strip.centerAlignContent();
  s.days.forEach((d, i) => {
    const c = strip.addStack(); c.layoutVertically(); c.centerAlignContent(); c.size = new Size(0, 30);
    const l = c.addStack(); l.addSpacer(); text(l, weekday(d.date, "short"), Font.semiboldSystemFont(10), i === 0 ? C.chalk : C.fog); l.addSpacer();
    c.addSpacer(4);
    const m = c.addStack(); m.addSpacer();
    const p = m.addStack(); p.size = new Size(d.kind === "lift" ? 18 : 6, 6); p.cornerRadius = 3;
    p.backgroundColor = d.kind === "lift" ? (i === 0 && s.done ? C.fresh : C.chalk) : new Color("#ffffff", d.kind === "routine" ? 0.4 : 0.2);
    m.addSpacer();
    if (i < s.days.length - 1) strip.addSpacer();
  });
  return w;
}

function ring(score, color) {
  const dc = new DrawContext(), n = 120; dc.size = new Size(n, n); dc.opaque = false; dc.respectScreenScale = true;
  const arc = (from, to, col, wdt) => {
    const p = new Path(), pts = [], r = n / 2 - wdt;
    for (let a = from; a <= to; a += 0.02) pts.push(new Point(n / 2 + r * Math.cos(a), n / 2 + r * Math.sin(a)));
    p.addLines(pts); dc.addPath(p); dc.setStrokeColor(col); dc.setLineWidth(wdt); dc.strokePath();
  };
  const start = Math.PI * 0.75, span = Math.PI * 1.5;
  arc(start, start + span, new Color("#ffffff", 0.25), 9);
  if (score != null) arc(start, start + (span * Math.max(2, score)) / 100, color, 9);
  return dc.getImage();
}

function lockCircular(s) {
  const w = new ListWidget(); w.addAccessoryWidgetBackground = true;
  w.backgroundImage = ring(s.ready?.score ?? null, Color.white());
  w.addSpacer();
  const a = w.addStack(); a.addSpacer(); text(a, s.ready ? String(s.ready.score) : "—", Font.heavySystemFont(18)); a.addSpacer();
  const b = w.addStack(); b.addSpacer(); text(b, s.done ? "done" : s.kind === "lift" ? "lift" : "rest", Font.semiboldSystemFont(9)); b.addSpacer();
  w.addSpacer();
  w.refreshAfterDate = new Date(Date.now() + 30 * 60e3);
  return w;
}
function lockRect(s) {
  const w = new ListWidget();
  text(w, s.title, Font.heavySystemFont(15), Color.white());
  text(w, s.done ? "Done today" : s.kind === "lift" ? `${s.sub}, ${s.week}/${s.planned} this week` : s.sub, Font.mediumSystemFont(12), Color.white());
  text(w, [s.ready ? `Ready ${s.ready.score}` : null, s.sleep ? `sleep ${hm(s.sleep)}` : null].filter(Boolean).join(", ") || "Check in to get readiness", Font.mediumSystemFont(12), Color.white());
  w.refreshAfterDate = new Date(Date.now() + 30 * 60e3);
  return w;
}
function lockInline(s) { const w = new ListWidget(); text(w, s.done ? `${s.title}, done` : s.title, Font.semiboldSystemFont(12)); return w; }

function message(t, d) {
  const w = base({ band: "none" }); w.setPadding(14, 15, 14, 15);
  text(w, t, Font.heavySystemFont(17), C.chalk, 2); w.addSpacer(4); text(w, d, Font.mediumSystemFont(12), C.fog, 4);
  return w;
}

// ── run ─────────────────────────────────────────────
let key = syncKey();
if (!key && config.runsInApp) key = await askKey();
let widget;
if (!key) widget = message("Connect Rep", "Tap to open Scriptable, run this script and paste your sync key.");
else {
  const d = await load(key);
  if (d.error) widget = message("Rep can't connect", d.error === "unknown key" ? "That sync key doesn't match. Copy the script again from Rep." : "No connection right now. It'll try again soon.");
  else {
    const s = summarize(d), fam = config.widgetFamily || "medium";
    widget = fam === "small" ? small(s) : fam === "accessoryCircular" ? lockCircular(s) : fam === "accessoryRectangular" ? lockRect(s) : fam === "accessoryInline" ? lockInline(s) : medium(s);
  }
}
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentMedium();
Script.complete();
