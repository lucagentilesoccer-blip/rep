// Turns the raw Apple Health sleep samples the morning Shortcut sends into one night's summary.
// The Shortcut sends one line per sample: "<stage>;<start>;<end>" (any of ; | tab works), e.g.
//   Core;2026-12-08T00:12:00-05:00;2026-12-08T00:58:00-05:00
// Stage names vary by iOS version and language setting, so they're matched loosely.
const kindOf = (v) => {
  const s = String(v).toLowerCase();
  if (s.includes("deep")) return "d";
  if (s.includes("rem")) return "r";
  if (s.includes("awake") || s.includes("wach") || s.includes("éveil")) return "a";
  if (s.includes("bed")) return "b";
  if (s.includes("core") || s.includes("asleep") || s.includes("unspecified") || s.includes("light")) return "c";
  return null;
};
const when = (t) => { const n = Date.parse(String(t).trim().replace(" at ", " ")); return Number.isFinite(n) ? n : null; };

export function parseSleep(text) {
  if (!text || typeof text !== "string") return null;
  const segs = [];
  for (const line of text.split(/\r?\n/)) {
    const p = line.split(/[;|\t]/); if (p.length < 3) continue;
    const k = kindOf(p[0]), s = when(p[1]), e = when(p[2]);
    if (k && s && e && e > s && e - s < 16 * 36e5) segs.push({ k, s, e });
  }
  const sleepSegs = segs.filter((x) => x.k !== "b").sort((a, b) => a.s - b.s);
  if (!sleepSegs.some((x) => x.k !== "a")) return null;
  // the main sleep: group samples less than 90 minutes apart, keep the group with the most time asleep (no naps)
  const groups = []; let g = null;
  for (const x of sleepSegs) { if (!g || x.s - g.end > 90 * 6e4) { g = { segs: [], end: 0 }; groups.push(g); } g.segs.push(x); g.end = Math.max(g.end, x.e); }
  const asleepIn = (gr) => gr.segs.filter((x) => x.k !== "a").reduce((t, x) => t + (x.e - x.s), 0);
  const main = groups.sort((a, b) => asleepIn(b) - asleepIn(a))[0].segs;
  const asleep = main.filter((x) => x.k !== "a");
  const on = asleep[0].s, off = Math.max(...asleep.map((x) => x.e));
  const mins = { d: 0, r: 0, c: 0, a: 0 };
  for (const x of main) if (x.s >= on && x.e <= off + 6e4) mins[x.k] += (x.e - x.s) / 6e4;
  // a wake-up is an awake stretch of a minute or more between falling asleep and waking for the day;
  // a gap between asleep samples counts as awake too. Back-to-back awake bits count once.
  const tl = main.filter((x) => x.e > on && x.s < off).sort((a, b) => a.s - b.s);
  let wakeups = 0, cur = null, cursor = on;
  const flush = () => { if (cur && cur.e - cur.s >= 6e4 && cur.s > on && cur.e < off) wakeups++; cur = null; };
  for (const x of tl) {
    if (x.s - cursor >= 6e4) { if (!cur) cur = { s: cursor, e: x.s }; else cur.e = x.s; }
    if (x.k === "a") { if (!cur) cur = { s: x.s, e: x.e }; else cur.e = Math.max(cur.e, x.e); }
    else if (x.s >= (cur?.e ?? 0)) flush();
    cursor = Math.max(cursor, x.e);
  }
  flush();
  // a compact hypnogram for drawing: [minutes after falling asleep, length in minutes, stage]
  const hyp = tl.map((x) => [Math.round((x.s - on) / 6e4), Math.max(1, Math.round((x.e - x.s) / 6e4)), x.k]).slice(0, 160);
  const r = (n) => Math.round(n);
  return { on, off, asleep: r(mins.d + mins.r + mins.c), deep: r(mins.d), rem: r(mins.r), core: r(mins.c), awake: r(mins.a), wakeups, hyp };
}
