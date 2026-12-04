// Rep widgets for Scriptable (free on the App Store).
// Set up from Rep: Settings → Home Screen widget. That copies this script with your sync key filled in.
// The key is kept in Scriptable's Keychain after the first run, never in this public file.
//
// One script, several widgets. Add a Scriptable widget, then Edit Widget → Parameter:
//   (blank)    today's workout      small, medium, large (large lists today's lifts and weights)
//   ready      readiness            small, medium, Lock Screen
//   week       your week            small, medium, Lock Screen circle
//   strength   your main lifts      small, medium
// Tapping any widget runs the "Open Rep" shortcut, which opens Rep from your Home Screen.

const KEY = ""; // filled in when you copy the script from Rep
const API = "https://yifgdxcmcaiqnojtqzft.supabase.co/rest/v1/rpc/rep_widget";
const APIKEY = "sb_publishable_SAcDe3rORrvObMdXpgpFnA_rxwhNtkz";
const TAP = "shortcuts://run-shortcut?name=" + encodeURIComponent("Open Rep");

const C = {
  slate: new Color("#0b1020"), chalk: new Color("#f5f3ee"), fog: new Color("#9aa3b5"), dim: new Color("#6b7486"),
  fresh: new Color("#3ddbb4"), steady: new Color("#f2b544"), drained: new Color("#f2556b"), rule: new Color("#ffffff", 0.14),
};
// the same readiness field as the app: the background is the data
const FIELD = { fresh: ["#1fbf9a", "#2a3f9c"], steady: ["#e0a238", "#4a3a8c"], drained: ["#e0485f", "#2d2a6e"], none: ["#6b7fd7", "#3a2a6e"] };
const LABEL = { fresh: "Ready to push", steady: "Steady", drained: "Take it easy" };
const F = { // heavy for headlines, black for numbers (closest to the app's stamped plate numbers)
  head: (s) => Font.heavySystemFont(s), num: (s) => Font.blackSystemFont(s), label: (s) => Font.semiboldSystemFont(s), body: (s) => Font.mediumSystemFont(s),
};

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
  if (k.length >= 32) { Keychain.set("rep.key", k); return k; }
  return null;
}
const fm = FileManager.local(), cache = fm.joinPath(fm.documentsDirectory(), "rep-widget.json");
async function load(key) {
  try {
    const r = new Request(API);
    r.method = "POST"; r.timeoutInterval = 12;
    r.headers = { apikey: APIKEY, "Content-Type": "application/json" };
    r.body = JSON.stringify({ p_key: key });
    const j = await r.loadJSON();
    if (r.response.statusCode >= 400) throw new Error(j?.message || `HTTP ${r.response.statusCode}`);
    fm.writeString(cache, JSON.stringify(j));
    return j;
  } catch (e) {
    if (fm.fileExists(cache)) return JSON.parse(fm.readString(cache));
    return { error: e.message };
  }
}

// ── helpers ─────────────────────────────────────────
const pad = (n) => String(n).padStart(2, "0");
const isoLocal = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = isoLocal(new Date());
const hm = (min) => (min ? `${Math.floor(min / 60)}h${pad(Math.round(min % 60))}` : "—");
const fmt = (pattern, d) => { const f = new DateFormatter(); f.dateFormat = pattern; return f.string(d); };
const day = (iso, p = "EEEE") => fmt(p, new Date(`${iso}T12:00:00`));
const clock = (t) => { const f = new DateFormatter(); f.useNoDateStyle(); f.useShortTimeStyle(); return f.string(new Date(t)); };

function summarize(d) {
  const w = d.widget || {}, t = (w.days || []).find((x) => x.date === today);
  const h = (d.health || []).find((x) => x.date === today) || {};
  const ready = w.ready && w.ready.date === today ? w.ready : null;
  const done = w.lastLift === today;
  const ev = (d.events || []).find((e) => isoLocal(new Date(e.start)) === today);
  let sub;
  if (!t) sub = "Open Rep to refresh";
  else if (done) sub = "Done today";
  else if (t.kind === "lift") sub = `${t.lifts} lifts`;
  else sub = t.am || "Recovery day";
  return {
    title: t ? t.title : "Rep", kind: t?.kind || "rest", sub, done, kick: t?.kind === "lift" ? (t.after === false ? "Today's workout" : "After school") : "Today",
    ready, band: ready?.key || "none",
    sleep: h.sleep ?? (w.date === today ? w.sleep : null), hrv: h.hrv ?? (w.date === today ? w.hrv : null), sleepTarget: w.sleepTarget || 8,
    week: w.week ?? 0, planned: w.planned ?? 0, streak: w.streak ?? 0, sets: w.sets ?? 0, prs: w.prs ?? 0,
    days: (w.days || []).filter((x) => x.date >= today).slice(0, 7), heat: w.heat || [], strength: w.strength || [],
    ex: w.date === today ? w.ex || [] : [], atlas: w.date === today ? w.atlas : null, ev,
  };
}

// ── drawing ─────────────────────────────────────────
const SIZES = { small: [170, 170], medium: [364, 170], large: [364, 382] };
// soft aura: two glowing fields over slate, faked with stacked translucent circles (Scriptable has no blur)
function aura(band, fam) {
  const [w, h] = SIZES[fam] || SIZES.medium, dc = new DrawContext();
  dc.size = new Size(w, h); dc.opaque = true; dc.respectScreenScale = false;
  dc.setFillColor(C.slate); dc.fillRect(new Rect(0, 0, w, h));
  const [a, b] = FIELD[band] || FIELD.none;
  const blob = (hex, cx, cy, r, peak) => { for (let i = 28; i >= 1; i--) { const k = i / 28, rr = r * k; dc.setFillColor(new Color(hex, (peak / 28) * (1.15 - k))); dc.fillEllipse(new Rect(cx - rr, cy - rr, rr * 2, rr * 2)); } };
  blob(a, w * 0.12, h * 0.02, Math.max(w, h) * 0.85, 0.9);
  blob(b, w * 0.95, h * 0.9, Math.max(w, h) * 0.75, 0.75);
  dc.setFillColor(new Color("#0b1020", 0.18)); dc.fillRect(new Rect(0, 0, w, h));
  return dc.getImage();
}
function base(s, fam, p = [15, 16, 15, 16]) {
  const w = new ListWidget();
  w.backgroundImage = aura(s.band, fam);
  w.setPadding(...p);
  w.url = TAP;
  w.refreshAfterDate = new Date(Date.now() + 30 * 60e3);
  return w;
}
function text(stack, str, font, color = C.chalk, lines = 1, scale = 0.6) {
  const t = stack.addText(String(str)); t.font = font; t.textColor = color; t.lineLimit = lines; t.minimumScaleFactor = scale; return t;
}
function dot(stack, color, size = 8) { const d = stack.addStack(); d.size = new Size(size, size); d.cornerRadius = size / 2; d.backgroundColor = color; return d; }
function rule(stack) { const r = stack.addStack(); r.size = new Size(0, 1); r.backgroundColor = C.rule; r.addSpacer(); return r; }
function row(stack) { const r = stack.addStack(); r.layoutHorizontally(); r.centerAlignContent(); return r; }
const bandColor = (b) => C[b] || C.fog;
function bar(stack, frac, color, width) { // thin meter, like the app's
  const t = stack.addStack(); t.size = new Size(width, 4); t.cornerRadius = 2; t.backgroundColor = new Color("#ffffff", 0.14);
  const f = t.addStack(); f.size = new Size(Math.max(4, width * Math.min(1, frac)), 4); f.cornerRadius = 2; f.backgroundColor = color; t.addSpacer();
}
function readyChip(stack, s) {
  if (!s.ready) return;
  dot(stack, bandColor(s.band), 7); stack.addSpacer(4); text(stack, s.ready.score, F.num(14));
}
// 7-day strip: a pill on lift days, a dot otherwise; today brighter
function strip(w, s) {
  const st = row(w);
  s.days.forEach((d, i) => {
    const c = st.addStack(); c.layoutVertically();
    const l = row(c); l.addSpacer(); text(l, day(d.date, "EEEEE"), F.label(10), i === 0 ? C.chalk : C.fog); l.addSpacer();
    c.addSpacer(4);
    const m = row(c); m.addSpacer();
    const p = m.addStack(); p.size = new Size(d.kind === "lift" ? 18 : 6, 6); p.cornerRadius = 3;
    p.backgroundColor = d.kind === "lift" ? (i === 0 && s.done ? C.fresh : C.chalk) : new Color("#ffffff", d.kind === "routine" ? 0.4 : 0.2);
    m.addSpacer();
    if (i < s.days.length - 1) st.addSpacer();
  });
}
// 4 × 7 grid of the last 28 days, oldest first
function heat(stack, s, cell = 11, gap = 3) {
  const g = stack.addStack(); g.layoutVertically();
  for (let r = 0; r < 4; r++) {
    const rw = g.addStack(); rw.layoutHorizontally();
    for (let c = 0; c < 7; c++) {
      const v = s.heat[r * 7 + c] ?? 0, q = rw.addStack(); q.size = new Size(cell, cell); q.cornerRadius = 3;
      q.backgroundColor = v === 2 ? C.chalk : v === 1 ? new Color("#f5f3ee", 0.35) : new Color("#ffffff", 0.08);
      if (c < 6) rw.addSpacer(gap);
    }
    if (r < 3) g.addSpacer(gap);
  }
}
function ring(frac, color, n = 120, wdt = 9) {
  const dc = new DrawContext(); dc.size = new Size(n, n); dc.opaque = false; dc.respectScreenScale = true;
  const arc = (from, to, col) => {
    const p = new Path(), pts = [], r = n / 2 - wdt;
    for (let a = from; a <= to; a += 0.02) pts.push(new Point(n / 2 + r * Math.cos(a), n / 2 + r * Math.sin(a)));
    if (pts.length < 2) return;
    p.addLines(pts); dc.addPath(p); dc.setStrokeColor(col); dc.setLineWidth(wdt); dc.strokePath();
  };
  const start = Math.PI * 0.75, span = Math.PI * 1.5;
  arc(start, start + span, new Color("#ffffff", 0.22));
  if (frac != null) arc(start, start + span * Math.max(0.02, Math.min(1, frac)), color);
  return dc.getImage();
}
const eventLine = (s) => (s.ev ? `${day(today)}, ${s.ev.kind === "game" ? "game" : "practice"} ${clock(s.ev.start)}` : day(today));

// ── today ───────────────────────────────────────────
function todaySmall(s) {
  const w = base(s, "small", [14, 15, 14, 15]);
  const top = row(w); text(top, day(today), F.label(13)); top.addSpacer(); readyChip(top, s);
  w.addSpacer();
  text(w, s.kick, F.body(12), C.fog);
  text(w, s.title, F.head(26), C.chalk, 2);
  w.addSpacer(2);
  text(w, s.sub, F.body(13), s.done ? C.fresh : C.fog);
  return w;
}
function todayMedium(s) {
  const w = base(s, "medium", [14, 16, 13, 16]);
  const r = row(w);
  const L = r.addStack(); L.layoutVertically();
  text(L, eventLine(s), F.label(13));
  L.addSpacer(6);
  text(L, s.title, F.head(30), C.chalk, 1);
  text(L, s.sub, F.body(13), s.done ? C.fresh : C.fog);
  r.addSpacer();
  const R = r.addStack(); R.layoutVertically();
  const a = row(R); a.addSpacer(); if (s.ready) { dot(a, bandColor(s.band), 8); a.addSpacer(5); } text(a, s.ready ? s.ready.score : "—", F.num(30));
  const b = row(R); b.addSpacer(); text(b, s.ready ? LABEL[s.band] : "Check in", F.body(11), C.fog);
  R.addSpacer(6);
  for (const [v, k] of [[hm(s.sleep), "sleep"], [s.hrv ? Math.round(s.hrv) : "—", "HRV"]]) { const q = row(R); q.addSpacer(); text(q, v, F.num(14)); q.addSpacer(4); text(q, k, F.body(11), C.fog); }
  w.addSpacer();
  strip(w, s);
  return w;
}
function todayLarge(s) {
  const w = base(s, "large", [16, 18, 16, 18]);
  const top = row(w); text(top, eventLine(s), F.label(14)); top.addSpacer(); readyChip(top, s);
  w.addSpacer(10);
  text(w, s.kick, F.body(13), C.fog);
  text(w, s.title, F.head(36), C.chalk, 1);
  text(w, s.sub, F.body(14), s.done ? C.fresh : C.fog);
  w.addSpacer(10);
  if (s.ex.length) {
    s.ex.slice(0, 6).forEach((e) => {
      rule(w); w.addSpacer(6);
      const q = row(w); text(q, e.n, F.label(14), C.chalk, 1, 0.75); q.addSpacer(8);
      if (e.w) { text(q, e.w, F.num(14)); q.addSpacer(3); text(q, "lb", F.body(11), C.fog); q.addSpacer(10); }
      text(q, e.s, F.num(13), C.fog);
      w.addSpacer(6);
    });
    rule(w);
  } else if (s.atlas) {
    rule(w); w.addSpacer(8); text(w, s.atlas, F.body(14), C.chalk, 5, 0.8);
  }
  w.addSpacer();
  if (s.ex.length && s.atlas) { text(w, s.atlas, F.body(12), C.fog, 2, 0.8); w.addSpacer(10); }
  strip(w, s);
  return w;
}

// ── readiness ───────────────────────────────────────
function readySmall(s) {
  const w = base(s, "small", [14, 15, 14, 15]);
  const top = row(w); text(top, "Readiness", F.label(13)); top.addSpacer(); dot(top, bandColor(s.band), 8);
  w.addSpacer();
  text(w, s.ready ? s.ready.score : "—", F.num(50), s.ready ? C.chalk : C.fog);
  text(w, s.ready ? LABEL[s.band] : "Check in to get a score", F.body(12), s.ready ? bandColor(s.band) : C.fog, 2);
  w.addSpacer(8);
  const a = row(w); text(a, hm(s.sleep), F.num(13)); a.addSpacer(4); text(a, "sleep", F.body(11), C.fog); a.addSpacer();
  text(a, s.hrv ? Math.round(s.hrv) : "—", F.num(13)); a.addSpacer(4); text(a, "HRV", F.body(11), C.fog);
  return w;
}
function readyMedium(s) {
  const w = base(s, "medium", [15, 18, 15, 18]);
  const r = row(w);
  const L = r.addStack(); L.layoutVertically();
  text(L, "Readiness", F.label(13));
  L.addSpacer(2);
  text(L, s.ready ? s.ready.score : "—", F.num(56), s.ready ? C.chalk : C.fog);
  text(L, s.ready ? LABEL[s.band] : "Check in in Rep", F.body(13), s.ready ? bandColor(s.band) : C.fog);
  r.addSpacer(22);
  const R = r.addStack(); R.layoutVertically();
  const line = (k, v, frac, col) => { const a = row(R); text(a, k, F.body(12), C.fog); a.addSpacer(); text(a, v, F.num(14)); R.addSpacer(5); bar(R, frac, col, 140); R.addSpacer(12); };
  line("Sleep", hm(s.sleep), s.sleep ? s.sleep / 60 / s.sleepTarget : 0, s.sleep && s.sleep / 60 >= s.sleepTarget - 0.5 ? C.fresh : C.steady);
  line("HRV", s.hrv ? `${Math.round(s.hrv)} ms` : "—", s.hrv ? Math.min(1, s.hrv / 100) : 0, C.chalk);
  const t = row(R); text(t, "Today", F.body(12), C.fog); t.addSpacer(); text(t, s.title, F.label(13), C.chalk, 1, 0.7);
  return w;
}

// ── week ────────────────────────────────────────────
function weekSmall(s) {
  const w = base(s, "small", [14, 15, 14, 15]);
  const top = row(w); text(top, "This week", F.label(13)); top.addSpacer(); text(top, `${s.streak} wk streak`, F.body(11), C.fog);
  w.addSpacer(6);
  const n = row(w); text(n, s.week, F.num(40)); text(n, `/${s.planned}`, F.num(22), C.fog); n.addSpacer();
  text(w, "lifts done", F.body(12), C.fog);
  w.addSpacer();
  heat(w, s, 15, 3);
  return w;
}
function weekMedium(s) {
  const w = base(s, "medium", [15, 18, 15, 18]);
  const r = row(w);
  const L = r.addStack(); L.layoutVertically();
  text(L, "This week", F.label(13));
  L.addSpacer(4);
  const n = row(L); text(n, s.week, F.num(46)); text(n, `/${s.planned}`, F.num(24), C.fog);
  text(L, "lifts done", F.body(12), C.fog);
  L.addSpacer();
  const st = row(L);
  for (const [v, k] of [[s.sets, "sets"], [s.prs, "PRs"], [s.streak, "wk streak"]]) { text(st, v, F.num(15)); st.addSpacer(3); text(st, k, F.body(11), C.fog); st.addSpacer(10); }
  r.addSpacer();
  const R = r.addStack(); R.layoutVertically();
  text(R, "Last 4 weeks", F.body(11), C.fog); R.addSpacer(6);
  heat(R, s, 15, 4);
  return w;
}

// ── strength ────────────────────────────────────────
function strengthSmall(s) {
  const w = base(s, "small", [14, 15, 14, 15]);
  const top = s.strength[0];
  text(w, "Strength", F.label(13));
  w.addSpacer();
  if (!top) { text(w, "Log a lift with weights to see your estimated max.", F.body(13), C.fog, 4); return w; }
  text(w, top.n, F.body(12), C.fog, 2);
  const n = row(w); text(n, top.now, F.num(40)); n.addSpacer(3); text(n, "lb", F.body(13), C.fog);
  text(w, top.ch ? `${top.ch > 0 ? "+" : ""}${top.ch} lb in 4 weeks` : "Estimated max", F.label(12), top.ch > 0 ? C.fresh : C.fog);
  return w;
}
function strengthMedium(s) {
  const w = base(s, "medium", [15, 18, 15, 18]);
  const h = row(w); text(h, "Strength", F.label(13)); h.addSpacer(); text(h, "estimated max, 4-week change", F.body(11), C.fog);
  w.addSpacer(8);
  if (!s.strength.length) { text(w, "Log a lift with weights to see your estimated max.", F.body(13), C.fog, 3); return w; }
  s.strength.forEach((x, i) => {
    if (i) { w.addSpacer(7); rule(w); w.addSpacer(7); }
    const q = row(w); text(q, x.n, F.label(14), C.chalk, 1, 0.7); q.addSpacer(8);
    text(q, x.now, F.num(17)); q.addSpacer(3); text(q, "lb", F.body(11), C.fog); q.addSpacer(10);
    const c = q.addStack(); c.size = new Size(48, 0); c.addSpacer(); text(c, x.ch ? `${x.ch > 0 ? "+" : ""}${x.ch}` : "0", F.num(13), x.ch > 0 ? C.fresh : C.fog);
  });
  w.addSpacer();
  return w;
}

// ── Lock Screen ─────────────────────────────────────
function lockCircular(s, mode) {
  const w = new ListWidget(); w.addAccessoryWidgetBackground = true; w.url = TAP;
  const isWeek = mode === "week";
  w.backgroundImage = ring(isWeek ? (s.planned ? s.week / s.planned : 0) : s.ready ? s.ready.score / 100 : null, Color.white());
  w.addSpacer();
  const a = row(w); a.addSpacer(); text(a, isWeek ? `${s.week}/${s.planned}` : s.ready ? s.ready.score : "—", F.num(isWeek ? 15 : 18), Color.white()); a.addSpacer();
  const b = row(w); b.addSpacer(); text(b, isWeek ? "lifts" : s.done ? "done" : s.kind === "lift" ? "lift" : "rest", F.label(9), Color.white()); b.addSpacer();
  w.addSpacer();
  w.refreshAfterDate = new Date(Date.now() + 30 * 60e3);
  return w;
}
function lockRect(s, mode) {
  const w = new ListWidget(); w.url = TAP;
  if (mode === "ready") {
    text(w, s.ready ? `Readiness ${s.ready.score}` : "Readiness", F.head(15), Color.white());
    text(w, s.ready ? LABEL[s.band] : "Check in in Rep", F.body(12), Color.white());
    text(w, `Sleep ${hm(s.sleep)}${s.hrv ? `, HRV ${Math.round(s.hrv)}` : ""}`, F.body(12), Color.white());
  } else {
    text(w, s.title, F.head(15), Color.white());
    text(w, s.done ? "Done today" : s.kind === "lift" ? `${s.sub}, ${s.week}/${s.planned} this week` : s.sub, F.body(12), Color.white());
    text(w, [s.ready ? `Ready ${s.ready.score}` : null, s.sleep ? `sleep ${hm(s.sleep)}` : null].filter(Boolean).join(", ") || "Check in to get readiness", F.body(12), Color.white());
  }
  w.refreshAfterDate = new Date(Date.now() + 30 * 60e3);
  return w;
}
function lockInline(s, mode) {
  const w = new ListWidget(); w.url = TAP;
  text(w, mode === "ready" ? (s.ready ? `Readiness ${s.ready.score}` : "Rep") : mode === "week" ? `${s.week} of ${s.planned} lifts this week` : s.done ? `${s.title}, done` : s.title, F.label(12));
  return w;
}

function message(t, d, fam = "medium") {
  const w = base({ band: "none" }, SIZES[fam] ? fam : "medium");
  text(w, t, F.head(17), C.chalk, 2); w.addSpacer(4); text(w, d, F.body(12), C.fog, 4);
  return w;
}

function build(s, fam, mode) {
  if (fam === "accessoryCircular") return lockCircular(s, mode);
  if (fam === "accessoryRectangular") return lockRect(s, mode);
  if (fam === "accessoryInline") return lockInline(s, mode);
  const size = fam === "small" ? "small" : fam === "large" || fam === "extraLarge" ? "large" : "medium";
  if (mode === "ready") return size === "small" ? readySmall(s) : readyMedium(s);
  if (mode === "week") return size === "small" ? weekSmall(s) : weekMedium(s);
  if (mode === "strength") return size === "small" ? strengthSmall(s) : strengthMedium(s);
  return size === "small" ? todaySmall(s) : size === "large" ? todayLarge(s) : todayMedium(s);
}

// ── run ─────────────────────────────────────────────
const fam = config.widgetFamily || "medium", mode = String(args.widgetParameter || "").trim().toLowerCase();
let key = syncKey();
if (!key && config.runsInApp) key = await askKey();
if (!key) {
  const w = message("Connect Rep", "Open Scriptable, run this script and paste your sync key.", fam);
  config.runsInWidget ? Script.setWidget(w) : await w.presentMedium();
} else {
  const d = await load(key);
  const err = d.error && (String(d.error).includes("unknown key") ? message("Rep can't connect", "That sync key doesn't match. Copy the script again from Rep.", fam) : message("No connection", "It'll try again soon.", fam));
  if (config.runsInWidget) Script.setWidget(err || build(summarize(d), fam, mode));
  else if (err) await err.presentMedium();
  else {
    // running inside Scriptable: preview any of the widgets
    const s = summarize(d), opts = [["Today, small", "small", ""], ["Today, medium", "medium", ""], ["Today, large", "large", ""], ["Readiness, small", "small", "ready"], ["Readiness, medium", "medium", "ready"], ["Week, small", "small", "week"], ["Week, medium", "medium", "week"], ["Strength, small", "small", "strength"], ["Strength, medium", "medium", "strength"]];
    const a = new Alert(); a.title = "Preview a Rep widget"; a.message = "Set the Parameter in Edit Widget to ready, week or strength. Leave it blank for today's workout.";
    opts.forEach(([n]) => a.addAction(n)); a.addCancelAction("Done");
    const i = await a.presentSheet();
    if (i >= 0) { const [, f, m] = opts[i], w = build(s, f, m); f === "small" ? await w.presentSmall() : f === "large" ? await w.presentLarge() : await w.presentMedium(); }
  }
}
Script.complete();
